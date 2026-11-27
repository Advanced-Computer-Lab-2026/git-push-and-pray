import test from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import mongoose from 'mongoose';
import jwt from 'jsonwebtoken';
import app from '../src/app.js';
import { env } from '../src/config/env.js';
import { connectDatabase } from '../src/config/database.js';
import User from '../src/models/User.js';
import Mail from '../src/models/Mail.js';
import StudentProfile from '../src/models/StudentProfile.js';
import { ROLES } from '../src/constants/roles.js';
import { mailService, sendMail } from '../src/services/mailService.js';
import { addAdvisor, removeAdvisor } from '../src/controllers/advisorController.js';

const makeToken = (user) =>
  jwt.sign(
    {
      id: user._id.toString(),
      _id: user._id.toString(),
      role: user.role,
      email: user.email,
      fullName: user.fullName,
      accountStatus: user.accountStatus || 'active',
    },
    env.jwtSecret,
    { expiresIn: '1h' }
  );

test('Req 13: advisor membership changes deliver both messages through SMTP', async (t) => {
  const coordinator = { _id: new mongoose.Types.ObjectId(), fullName: 'Test Coordinator' };
  const advisor = {
    _id: new mongoose.Types.ObjectId(),
    fullName: 'Test Advisor',
    email: 'advisor@guc.edu.eg',
    role: ROLES.ADVISOR,
    advisingStatus: 'pending',
    save: async () => {},
  };
  const delivered = [];
  t.mock.property(mongoose.connection, '_readyState', 1);
  t.mock.method(User, 'findOne', () => ({ select: async () => advisor }));
  t.mock.method(StudentProfile, 'find', () => ({
    then: (resolve) => resolve([]),
    lean: async () => [],
  }));
  t.mock.method(Mail, 'create', async (record) => ({ ...record, save: async () => {} }));
  t.mock.method(mailService, 'sendMail', (options) => sendMail(options, {
    createTransport: () => ({
      sendMail: async (message) => { delivered.push(message); },
    }),
  }));

  const req = { user: coordinator, body: { email: advisor.email } };
  const res = { status: () => ({ json: (body) => assert.equal(body.data.mailWarning, false) }) };
  await addAdvisor(req, res, assert.ifError);
  await removeAdvisor(req, res, assert.ifError);

  assert.equal(advisor.advisingStatus, 'removed');
  assert.deepEqual(delivered.map(({ to }) => to), [advisor.email, advisor.email]);
  assert.match(delivered[0].subject, /added/);
  assert.match(delivered[1].subject, /removed/);
});

test('Requirement 13: Mail system and Advisor notifications', async (t) => {
  const deliveredMessages = [];
  t.mock.method(mailService, 'sendMail', (options) =>
    sendMail(options, {
      createTransport: () => ({
        sendMail: async (message) => {
          deliveredMessages.push(message);
          return { messageId: 'test-message' };
        },
      }),
    }),
  );
  // Test 1: Authentication enforcement
  await t.test('Mail endpoints reject unauthenticated access with 401', async () => {
    const listRes = await request(app).get('/api/mails');
    assert.equal(listRes.status, 401);
    assert.equal(listRes.body.success, false);

    const getRes = await request(app).get('/api/mails/660c1d4285e6b12a83e01234');
    assert.equal(getRes.status, 401);

    const patchRes = await request(app).patch('/api/mails/660c1d4285e6b12a83e01234/read');
    assert.equal(patchRes.status, 401);

    const allRes = await request(app).patch('/api/mails/mark-all-read');
    assert.equal(allRes.status, 401);
  });

  // Connect to DB for real database tests
  if (mongoose.connection.readyState === 0) {
    await connectDatabase();
  }

  const coordinatorId = new mongoose.Types.ObjectId();
  const coordinatorUser = await User.create({
    _id: coordinatorId,
    fullName: 'Dr. Coordinator',
    email: `coord.${Date.now()}@guc.edu.eg`,
    role: ROLES.COORDINATOR,
    accountStatus: 'active',
    passwordHash: 'hashedpassword',
  });
  const coordToken = makeToken(coordinatorUser);

  const advisorId = new mongoose.Types.ObjectId();
  const advisorEmail = `adv.${Date.now()}@guc.edu.eg`;
  const advisorUser = await User.create({
    _id: advisorId,
    fullName: 'Prof. Advisor Test',
    email: advisorEmail,
    role: ROLES.ADVISOR,
    accountStatus: 'active',
    advisingStatus: 'removed', // start removed so we can add
    passwordHash: 'hashedpassword',
  });
  const advToken = makeToken(advisorUser);

  const otherAdvisorId = new mongoose.Types.ObjectId();
  const otherAdvisor = await User.create({
    _id: otherAdvisorId,
    fullName: 'Dr. Other Advisor',
    email: `other.${Date.now()}@guc.edu.eg`,
    role: ROLES.ADVISOR,
    accountStatus: 'active',
    passwordHash: 'hashedpassword',
  });
  const otherToken = makeToken(otherAdvisor);

  let addedMailId = null;
  let removedMailId = null;

  await t.test('sendMail service function creates mail document correctly', async () => {
    const mail = await sendMail({
      recipient: { user: advisorUser._id, email: advisorUser.email },
      sender: 'GUC Advising System',
      subject: 'Test Service Mail',
      body: 'Test body content',
      type: 'advisor_added',
      triggeredBy: { user: coordinatorUser._id, fullName: coordinatorUser.fullName },
    });

    assert.ok(mail._id);
    assert.equal(mail.recipient.email, advisorUser.email);
    assert.equal(mail.sender, 'GUC Advising System');
    assert.equal(mail.read, false);
    assert.equal(mail.readAt, null);

    await Mail.findByIdAndDelete(mail._id);
  });

  await t.test('sendMail delivers externally through the configured transport', async () => {
    let deliveredMessage;
    const mail = await sendMail(
      {
        recipient: { user: advisorUser._id, email: advisorUser.email },
        sender: 'GUC Advising System <test@example.com>',
        subject: 'SMTP delivery test',
        body: 'Test message',
        type: 'probation_warning',
        triggeredBy: { fullName: 'GUC Advising System' },
        deliverExternally: true,
      },
      {
        createTransport: () => ({
          sendMail: async (message) => {
            deliveredMessage = message;
            return { messageId: 'test-message' };
          },
        }),
      },
    );

    assert.equal(deliveredMessage.to, advisorEmail.toLowerCase());
    assert.equal(deliveredMessage.subject, 'SMTP delivery test');
    assert.ok(mail.emailDeliveredAt instanceof Date);
    await Mail.findByIdAndDelete(mail._id);
  });

  await t.test('Coordinator adding advisor sends added email and returns mailWarning: false', async () => {
    const res = await request(app)
      .post('/api/advisors')
      .set('Authorization', `Bearer ${coordToken}`)
      .send({ email: advisorEmail });

    assert.equal(res.status, 200);
    assert.equal(res.body.success, true);
    assert.equal(res.body.data.advisingStatus, 'active');
    assert.equal(res.body.data.mailWarning, false);

    // Verify Mail doc in MongoDB
    const mail = await Mail.findOne({
      'recipient.user': advisorUser._id,
      type: 'advisor_added',
    });
    assert.ok(mail, 'Advisor added email must exist in MongoDB');
    assert.equal(mail.subject, 'You have been added to the advising system');
    assert.ok(mail.body.includes(advisorUser.fullName), 'Body must address advisor by full name');
    assert.ok(mail.body.includes(coordinatorUser.fullName), "Body must state Coordinator's full name");
    assert.equal(mail.triggeredBy.fullName, coordinatorUser.fullName);
    assert.equal(mail.read, false);
    assert.ok(mail.emailDeliveredAt instanceof Date);
    assert.equal(deliveredMessages[0].to, advisorEmail);
    assert.equal(deliveredMessages[0].subject, mail.subject);
    addedMailId = mail._id.toString();
  });

  await t.test('Coordinator removing advisor sends removed email and soft-removes advisor', async () => {
    const res = await request(app)
      .delete('/api/advisors')
      .set('Authorization', `Bearer ${coordToken}`)
      .send({ email: advisorEmail });

    assert.equal(res.status, 200);
    assert.equal(res.body.success, true);
    assert.equal(res.body.data.advisingStatus, 'removed');
    assert.equal(res.body.data.mailWarning, false);

    // Verify Mail doc in MongoDB
    const mail = await Mail.findOne({
      'recipient.user': advisorUser._id,
      type: 'advisor_removed',
    });
    assert.ok(mail, 'Advisor removed email must exist in MongoDB');
    assert.equal(mail.subject, 'You have been removed from the advising system');
    assert.ok(mail.body.includes(advisorUser.fullName), 'Body must address advisor by full name');
    assert.ok(mail.body.includes(coordinatorUser.fullName), "Body must state Coordinator's full name");
    assert.equal(mail.read, false);
    assert.ok(mail.emailDeliveredAt instanceof Date);
    assert.equal(deliveredMessages[1].to, advisorEmail);
    assert.equal(deliveredMessages[1].subject, mail.subject);
    removedMailId = mail._id.toString();
  });

  await t.test('Failure path: mail creation error does not roll back advisor removal and returns mailWarning: true', async () => {
    // First, re-activate the advisor
    advisorUser.advisingStatus = 'active';
    await advisorUser.save();

    // Stub Mail.create to throw a DB error
    const originalCreate = Mail.create;
    Mail.create = async () => {
      throw new Error('Simulated DB storage failure during mail dispatch');
    };

    try {
      const res = await request(app)
        .delete('/api/advisors')
        .set('Authorization', `Bearer ${coordToken}`)
        .send({ email: advisorEmail });

      assert.equal(res.status, 200);
      assert.equal(res.body.success, true);
      assert.equal(res.body.data.advisingStatus, 'removed', 'Advisor removal must NOT roll back');
      assert.equal(res.body.data.mailWarning, true, 'Response must indicate mailWarning: true');

      // Verify in DB that advisor really is marked removed
      const checkUser = await User.findById(advisorUser._id);
      assert.equal(checkUser.advisingStatus, 'removed');
    } finally {
      // Restore original create
      Mail.create = originalCreate;
    }
  });

  await t.test('Removed advisor can still authenticate and see both mails (unreadCount = 2)', async () => {
    // Fetch mails as the removed advisor
    const res = await request(app)
      .get('/api/mails')
      .set('Authorization', `Bearer ${advToken}`);

    assert.equal(res.status, 200);
    assert.equal(res.body.success, true);
    assert.equal(res.body.unreadCount, 2);
    assert.equal(res.body.mails.length, 2);
    // Newest first: removed mail should be first, then added mail
    assert.equal(res.body.mails[0].type, 'advisor_removed');
    assert.equal(String(res.body.mails[0]._id), removedMailId);
    assert.equal(res.body.mails[1].type, 'advisor_added');
  });

  await t.test('Data isolation: another advisor receives 403 attempting to view or read the mail', async () => {
    const getRes = await request(app)
      .get(`/api/mails/${addedMailId}`)
      .set('Authorization', `Bearer ${otherToken}`);
    assert.equal(getRes.status, 403);
    assert.equal(getRes.body.success, false);

    const markRes = await request(app)
      .patch(`/api/mails/${addedMailId}/read`)
      .set('Authorization', `Bearer ${otherToken}`);
    assert.equal(markRes.status, 403);
    assert.equal(markRes.body.success, false);
  });

  await t.test('Advisor can view single mail and mark it as read', async () => {
    const getRes = await request(app)
      .get(`/api/mails/${addedMailId}`)
      .set('Authorization', `Bearer ${advToken}`);
    assert.equal(getRes.status, 200);
    assert.equal(getRes.body.data.subject, 'You have been added to the advising system');

    const markRes = await request(app)
      .patch(`/api/mails/${addedMailId}/read`)
      .set('Authorization', `Bearer ${advToken}`);
    assert.equal(markRes.status, 200);
    assert.equal(markRes.body.mail.read, true);
    assert.ok(markRes.body.mail.readAt);
    assert.equal(markRes.body.unreadCount, 1);
  });

  await t.test('Advisor can mark all mails as read in one action', async () => {
    const res = await request(app)
      .patch('/api/mails/mark-all-read')
      .set('Authorization', `Bearer ${advToken}`);

    assert.equal(res.status, 200);
    assert.equal(res.body.success, true);
    assert.equal(res.body.unreadCount, 0);

    // Verify unread count is 0
    const listRes = await request(app)
      .get('/api/mails')
      .set('Authorization', `Bearer ${advToken}`);
    assert.equal(listRes.body.unreadCount, 0);
    assert.equal(listRes.body.mails.every((m) => m.read === true), true);
  });

  // Clean up created test data
  await Mail.deleteMany({ 'recipient.user': advisorUser._id });
  await User.deleteMany({ _id: { $in: [coordinatorUser._id, advisorUser._id, otherAdvisor._id] } });
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
  }
});
