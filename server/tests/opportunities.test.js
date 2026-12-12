import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import dns from 'node:dns';
import mongoose from 'mongoose';
import request from 'supertest';
import app from '../src/app.js';
import { env } from '../src/config/env.js';
import { createMockToken } from '../src/middleware/authMiddleware.js';
import Mail from '../src/models/Mail.js';
import Notification from '../src/models/Notification.js';
import Opportunity from '../src/models/Opportunity.js';
import OpportunitySignup from '../src/models/OpportunitySignup.js';
import StudentProfile from '../src/models/StudentProfile.js';
import User from '../src/models/User.js';
import { durationLabel } from '../src/services/opportunityService.js';

// Opportunities: browsing and sign-up for both student kinds, opt-out, places, completion, certificates, admin rules.
const DAY = 86_400_000;
const URL = '/api/opportunities';
const db = {};
const as = (user) => ({ Authorization: `Bearer ${createMockToken({
  _id: String(user._id), id: String(user._id), role: user.role, fullName: user.fullName, accountStatus: 'active', advisingStatus: 'active',
})}` });
const inDays = (days) => new Date(new Date(Date.now() + days * DAY).setUTCHours(0, 0, 0, 0)).toISOString().slice(0, 10);
const body = (extra = {}) => ({
  title: 'Nursery Babysitter', department: 'GUC Nursery', category: 'childcare',
  description: 'Look after the children of teaching assistants.',
  startDate: inDays(7), endDate: inDays(7 + 16 * 7 - 1), pay: 3000, ...extra,
});
const create = (extra) => request(app).post(URL).set(as(db.admin)).send(body(extra));
const signUp = (user, id) => request(app).post(`${URL}/${id}/sign-ups`).set(as(user)).send({});
const optOut = (user, id) => request(app).post(`${URL}/sign-ups/${id}/opt-out`).set(as(user)).send({});
const certificate = (user, id) => request(app).get(`${URL}/sign-ups/${id}/certificate`).set(as(user));
const complete = (id, signupIds, decision = 'completed') =>
  request(app).post(`${URL}/${id}/completions`).set(as(db.admin)).send({ signupIds, decision });
/** Moves an opportunity into the past, as if its full duration were over. */
const finish = (id) => Opportunity.updateOne({ _id: id }, { $set: { startDate: inDays(-15), endDate: inDays(-1) } });

before(async () => {
  assert.ok(env.mongoDbName.startsWith('guc_test_'), 'refusing to run outside a guc_test_ database');
  if (env.mongoDnsServers.length > 0) dns.setServers(env.mongoDnsServers);
  await mongoose.connect(env.mongoUri, { dbName: env.mongoDbName, serverSelectionTimeoutMS: 15000 });
  await mongoose.connection.dropDatabase();
  await Promise.all([Opportunity.syncIndexes(), OpportunitySignup.syncIndexes()]);

  const make = (key, role) => ({ fullName: key, email: `${key.toLowerCase().replace(/ /g, '.')}@guc.edu.eg`, role, passwordHash: 'x' });
  [db.admin, db.advisor, db.normal, db.advising, db.other] = await User.insertMany([
    make('Opp Admin', 'administrator'),
    make('Opp Advisor', 'advisor'),
    make('Nada Normal', 'normal-student'),
    make('Adham Advising', 'advising-student'),
    make('Omar Other', 'normal-student'),
  ]);
  await StudentProfile.create({ user: db.normal._id, studentId: '58-91001', studentType: 'Normal Student', major: 'CS', currentSemester: 3 });
});

after(async () => {
  await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
});

test('duration labels describe semesters, weeks and days', () => {
  assert.equal(durationLabel('2027-02-06', '2027-05-28'), 'Whole semester (16 weeks)');
  assert.equal(durationLabel('2027-02-06', '2027-02-19'), '2 weeks');
  assert.equal(durationLabel('2027-02-06', '2027-02-06'), '1 day');
});

test('pay outside 2000 to 3500 EGP is rejected, the limits themselves are accepted', async () => {
  for (const pay of [1999, 3501, 2500.5, '', null]) {
    const res = await create({ pay });
    assert.equal(res.status, 400, `pay ${pay}`);
    assert.match(res.body.message, /pay/);
  }
  for (const pay of [2000, 3500]) assert.equal((await create({ title: `Pay ${pay}`, pay })).status, 201);
  await assert.rejects(Opportunity.create({ ...body(), pay: 4000 }), /pay/);
  await Opportunity.deleteMany({});
});

test('normal and advising students both browse, search, sign up once and see their own sign-ups', async () => {
  const { body: { data: nursery } } = await create();
  await create({ title: 'Graduation Ceremony Usher', department: 'Events Office', category: 'events', endDate: inDays(20), pay: 2000 });

  for (const student of [db.normal, db.advising]) {
    const list = await request(app).get(URL).set(as(student));
    assert.equal(list.status, 200);
    assert.equal(list.body.data.items.length, 2);
    const item = list.body.data.items.find((entry) => entry._id === nursery._id);
    assert.equal(item.durationLabel, 'Whole semester (16 weeks)');
    assert.equal(item.pay, 3000);
    assert.equal(item.signedUp, false);

    assert.equal((await signUp(student, nursery._id)).status, 201);
    assert.equal((await signUp(student, nursery._id)).status, 409);
    const mine = await request(app).get(`${URL}/sign-ups/me`).set(as(student));
    assert.deepEqual(mine.body.data.items.map((entry) => [entry.opportunity.title, entry.status]), [['Nursery Babysitter', 'active']]);
  }
  const search = await request(app).get(`${URL}?q=usher&category=events`).set(as(db.normal));
  assert.deepEqual(search.body.data.items.map((entry) => entry.title), ['Graduation Ceremony Usher']);
  const again = await request(app).get(URL).set(as(db.normal));
  assert.equal(again.body.data.items.find((entry) => entry._id === nursery._id).signedUp, true);
});

test('applying sends one mail telling the student an interview is required', async () => {
  const { body: { data: { _id } } } = await create({ title: 'Library Assistant', department: 'GUC Library' });
  const res = await signUp(db.other, _id);
  assert.equal(res.status, 201);
  assert.equal(res.body.data.interviewMailSent, true);
  assert.match(res.body.message, /interview/i);

  const mails = await Mail.find({ 'recipient.user': db.other._id, type: 'opportunity_interview' }).lean();
  assert.equal(mails.length, 1);
  assert.equal(mails[0].recipient.email, db.other.email);
  assert.match(mails[0].subject, /Interview required: Library Assistant/);
  assert.match(mails[0].body, /interview/i);
  assert.match(mails[0].body, /GUC Library/);
  await OpportunitySignup.deleteMany({ opportunity: _id });
  await Opportunity.deleteOne({ _id });
});

test('volunteering: unpaid opportunities are stored with pay 0, filtered by type, and edited without pay', async () => {
  const created = await create({ title: 'Open Day Volunteer', type: 'volunteer', pay: 9999 });
  assert.equal(created.status, 201);
  assert.equal(created.body.data.type, 'volunteer');
  assert.equal(created.body.data.pay, 0, 'any pay sent with volunteering is ignored');
  const paid = await create({ title: 'Paid Helper' });
  assert.equal(paid.body.data.type, 'paid');

  const volunteers = await request(app).get(`${URL}?type=volunteer`).set(as(db.normal));
  assert.deepEqual(volunteers.body.data.items.map((item) => item.title), ['Open Day Volunteer']);
  const paidOnly = await request(app).get(`${URL}?type=paid`).set(as(db.normal));
  assert.ok(paidOnly.body.data.items.every((item) => item.type === 'paid'));
  assert.ok(paidOnly.body.data.items.some((item) => item.title === 'Paid Helper'));

  // Editing keeps it unpaid; switching it to paid work needs a valid pay.
  const id = created.body.data._id;
  const edit = (extra) => request(app).put(`${URL}/${id}`).set(as(db.admin)).send(body({ title: 'Open Day Volunteer', ...extra }));
  assert.equal((await edit({ type: 'volunteer', places: 5 })).status, 200);
  assert.equal((await edit({ type: 'paid', pay: 1000 })).status, 400);
  const toPaid = await edit({ type: 'paid', pay: 2500 });
  assert.equal(toPaid.status, 200);
  assert.equal(toPaid.body.data.pay, 2500);

  await assert.rejects(Opportunity.create({ ...body(), type: 'volunteer', pay: 2000 }), /pay/);
  assert.equal((await Opportunity.create({ ...body(), type: 'volunteer', pay: 0 })).pay, 0);
  await Opportunity.deleteMany({ title: { $in: ['Open Day Volunteer', 'Paid Helper', 'Nursery Babysitter'] }, placesTaken: 0 });
});

test('places: the last place goes to one student only, and opting out frees it', async () => {
  const { body: { data: { _id } } } = await create({ title: 'One place', places: 1 });
  const results = await Promise.all([signUp(db.normal, _id), signUp(db.other, _id)]);
  assert.deepEqual(results.map((res) => res.status).sort(), [201, 409]);

  const winner = results[0].status === 201 ? db.normal : db.other;
  const loser = winner === db.normal ? db.other : db.normal;
  const signupId = results.find((res) => res.status === 201).body.data._id;
  assert.equal((await optOut(loser, signupId)).status, 404, "students cannot end someone else's sign-up");
  assert.equal((await optOut(winner, signupId)).status, 200);
  assert.equal((await optOut(winner, signupId)).status, 409);
  assert.equal((await signUp(loser, _id)).status, 201);
  assert.equal((await Opportunity.findById(_id).lean()).placesTaken, 1);
});

test('simultaneous sign-ups by one student keep one record and one place', async () => {
  const { body: { data: { _id } } } = await create({ title: 'Double click', places: 5 });
  const results = await Promise.all([signUp(db.normal, _id), signUp(db.normal, _id), signUp(db.normal, _id)]);
  assert.equal(results.filter((res) => res.status === 201).length, 1);
  assert.equal((await Opportunity.findById(_id).lean()).placesTaken, 1);
});

test('sign-ups close when the opportunity starts or the administrator closes it', async () => {
  const { body: { data: started } } = await create({ title: 'Started' });
  await Opportunity.updateOne({ _id: started._id }, { $set: { startDate: inDays(0) } });
  const late = await signUp(db.normal, started._id);
  assert.equal(late.status, 409);
  assert.match(late.body.message, /already started/);

  const { body: { data: closed } } = await create({ title: 'Closed' });
  assert.equal((await request(app).put(`${URL}/${closed._id}`).set(as(db.admin)).send(body({ title: 'Closed', status: 'closed' }))).status, 200);
  assert.match((await signUp(db.normal, closed._id)).body.message, /closed/);

  const list = await request(app).get(URL).set(as(db.normal));
  assert.ok(list.body.data.items.every((item) => !['Started', 'Closed'].includes(item.title)));
});

test('certificate: only after the full duration is completed and confirmed, and only for its owner', async () => {
  const { body: { data: { _id } } } = await create({ title: 'Certified role' });
  const signupId = (await signUp(db.normal, _id)).body.data._id;

  assert.equal((await certificate(db.normal, signupId)).status, 409, 'not before the opportunity starts');
  assert.equal((await complete(_id, [signupId])).status, 409, 'the administrator cannot confirm early');
  // The last day itself still counts as part of the duration.
  await Opportunity.updateOne({ _id }, { $set: { startDate: inDays(-13), endDate: inDays(0) } });
  assert.equal((await complete(_id, [signupId])).status, 409);

  await finish(_id);
  assert.equal((await certificate(db.normal, signupId)).status, 409, 'not before completion is confirmed');
  assert.equal((await complete(_id, [signupId])).body.data.updated, 1);
  assert.equal((await optOut(db.normal, signupId)).status, 409);

  const pdf = await certificate(db.normal, signupId).buffer(true).parse((res, done) => {
    const chunks = [];
    res.on('data', (chunk) => chunks.push(chunk));
    res.on('end', () => done(null, Buffer.concat(chunks)));
  });
  assert.equal(pdf.status, 200);
  assert.equal(pdf.headers['content-type'], 'application/pdf');
  assert.equal(pdf.body.subarray(0, 4).toString(), '%PDF');
  assert.equal((await certificate(db.other, signupId)).status, 404);
  assert.ok(await Notification.exists({ recipient: db.normal._id, title: 'Your certificate is ready', link: '/opportunities' }));
});

test('opting out midway or being recorded as not completed never gives a certificate', async () => {
  const { body: { data: { _id } } } = await create({ title: 'Left early' });
  const quitterId = (await signUp(db.normal, _id)).body.data._id;
  const absentId = (await signUp(db.advising, _id)).body.data._id;
  await Opportunity.updateOne({ _id }, { $set: { startDate: inDays(-3) } });
  assert.equal((await optOut(db.normal, quitterId)).status, 200, 'students can leave after the start date');
  await finish(_id);

  assert.equal((await complete(_id, [quitterId])).body.data.updated, 0, 'an opted-out sign-up cannot be completed');
  assert.equal((await complete(_id, [absentId], 'not-completed')).body.data.updated, 1);
  const quitter = await certificate(db.normal, quitterId);
  assert.equal(quitter.status, 409);
  assert.match(quitter.body.message, /opted out/);
  assert.equal((await certificate(db.advising, absentId)).status, 409);
});

test('editing: places cannot drop below sign-ups, ended opportunities are locked, students hear about changed terms', async () => {
  const { body: { data: { _id } } } = await create({ title: 'Editable', places: 3 });
  await signUp(db.normal, _id);
  await signUp(db.other, _id);
  const edit = (extra) => request(app).put(`${URL}/${_id}`).set(as(db.admin)).send(body({ title: 'Editable', places: 3, ...extra }));

  assert.equal((await edit({ places: 1 })).status, 409);
  assert.equal((await edit({ pay: 1000 })).status, 400);
  assert.equal((await edit({ endDate: inDays(2) })).status, 400, 'the end cannot be before the start');
  assert.equal((await edit({ pay: 3200 })).body.data.pay, 3200);
  assert.equal(await Notification.countDocuments({ title: 'Opportunity details changed', message: /Editable/ }), 2);

  const signups = await request(app).get(`${URL}/${_id}/sign-ups`).set(as(db.admin));
  assert.deepEqual(signups.body.data.items.map((item) => [item.student.fullName, item.studentId]), [['Nada Normal', '58-91001'], ['Omar Other', null]]);

  await finish(_id);
  assert.equal((await edit()).status, 409);
});

test('roles: only students sign up, only the administrator manages, and a login is required', async () => {
  const { body: { data: { _id } } } = await create({ title: 'Role checks' });
  assert.equal((await request(app).get(URL)).status, 401);
  for (const user of [db.admin, db.advisor]) assert.equal((await signUp(user, _id)).status, 403);
  for (const user of [db.normal, db.advising, db.advisor]) {
    assert.equal((await request(app).post(URL).set(as(user)).send(body())).status, 403);
    assert.equal((await request(app).get(`${URL}/manage`).set(as(user))).status, 403);
    assert.equal((await request(app).get(`${URL}/${_id}/sign-ups`).set(as(user))).status, 403);
    assert.equal((await request(app).post(`${URL}/${_id}/completions`).set(as(user)).send({})).status, 403);
  }
  assert.equal((await signUp(db.normal, 'not-an-id')).status, 400);
  assert.equal((await signUp(db.normal, new mongoose.Types.ObjectId())).status, 404);
});
