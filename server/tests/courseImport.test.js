import 'dotenv/config';
import { after, describe, it, before } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import request from 'supertest';
import mongoose from 'mongoose';
import jwt from 'jsonwebtoken';
import app from '../src/app.js';
import { env } from '../src/config/env.js';
import User from '../src/models/User.js';
import Course from '../src/models/Course.js';
import { ROLES } from '../src/constants/roles.js';
import { toCodeKey } from '../src/services/courseImportService.js';
import { connectDatabase } from '../src/config/database.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const fixture = (name) => path.join(__dirname, 'fixtures', name);

describe('Admin course CSV import (Req 128)', () => {
  let adminToken;
  let advisorToken;

  after(async () => {
    if (mongoose.connection.readyState !== 0) await mongoose.disconnect();
  });

  const setup = async () => {
    const uri = env.mongoUri || process.env.MONGODB_URI;
    if (!uri) throw new Error('MONGODB_URI is not defined');
    if (mongoose.connection.readyState === 0) {
      await connectDatabase();
    }

    await User.deleteMany({ email: { $in: ['csv-admin@guc.edu.eg', 'csv-advisor@guc.edu.eg'] } });
    await Course.deleteMany({
      $or: [
        { codeKey: { $regex: /^csen (102|801|811|812|813|901|902|701)$/ } },
        { code: { $in: ['CSEN 102', 'CSEN 701', 'CSEN 801', 'CSEN 811', 'CSEN 812', 'CSEN 813', 'CSEN 901', 'CSEN 902', 'HUMA 901'] } },
      ],
    });

    const admin = await User.create({
      fullName: 'CSV Admin',
      email: 'csv-admin@guc.edu.eg',
      role: ROLES.ADMINISTRATOR,
      passwordHash: 'unused-test-hash',
      accountStatus: 'active',
    });
    const advisor = await User.create({
      fullName: 'CSV Advisor',
      email: 'csv-advisor@guc.edu.eg',
      role: ROLES.ADVISOR,
      passwordHash: 'unused-test-hash',
      accountStatus: 'active',
    });

    adminToken = jwt.sign({ id: admin._id, role: ROLES.ADMINISTRATOR, email: admin.email }, env.jwtSecret, { expiresIn: '1h' });
    advisorToken = jwt.sign({ id: advisor._id, role: ROLES.ADVISOR, email: advisor.email }, env.jwtSecret, { expiresIn: '1h' });

    await Course.findOneAndUpdate(
      { codeKey: toCodeKey('CSEN 102') },
      {
        code: 'CSEN 102',
        codeKey: toCodeKey('CSEN 102'),
        name: 'Introduction to Computer Science',
        creditHours: 6,
        courseType: 'core',
        faculty: 'MET',
        recommendedSemester: 1,
        offeringSeason: 'Winter',
        offeringSeasons: ['Winter'],
        prerequisites: [],
      },
      { upsert: true }
    );
  };

  before(setup);

  it('creates valid new rows', async () => {
    await Course.deleteMany({ codeKey: { $in: ['csen 901', 'csen 902', 'huma 901'] } });
    const res = await request(app)
      .post('/api/admin/courses/import')
      .set('Cookie', [`token=${adminToken}`])
      .attach('file', fixture('valid-new.csv'));

    assert.equal(res.status, 200);
    assert.equal(res.body.data.created, 3);
    assert.equal(res.body.data.updated, 0);
    assert.equal(res.body.data.total, 3);

    const count = await Course.countDocuments({ codeKey: { $in: ['csen 901', 'csen 902', 'huma 901'] } });
    assert.equal(count, 3);
    const withPrereq = await Course.findOne({ codeKey: 'csen 901' }).lean();
    assert.deepEqual(withPrereq.prerequisites, ['CSEN 902']);
    // The faculty/major column also sets the major used by draft-course eligibility.
    assert.equal(withPrereq.major, 'CS');
    assert.equal((await Course.findOne({ codeKey: 'huma 901' }).lean()).major, 'All');
  });

  it('updates an existing code without creating a duplicate', async () => {
    const before = await Course.countDocuments({ codeKey: 'csen 102' });
    const res = await request(app)
      .post('/api/admin/courses/import')
      .set('Cookie', [`token=${adminToken}`])
      .attach('file', fixture('valid-update-existing.csv'));

    assert.equal(res.status, 200);
    assert.equal(res.body.data.created, 0);
    assert.equal(res.body.data.updated, 1);
    const after = await Course.countDocuments({ codeKey: 'csen 102' });
    assert.equal(after, before);
    const updated = await Course.findOne({ codeKey: 'csen 102' }).lean();
    assert.equal(updated.name, 'Introduction to Computer Science (Updated)');
  });

  it('updates a legacy course record without a normalized code key', async () => {
    await Course.deleteOne({ code: 'CSEN 701' });
    await Course.collection.insertOne({
      code: 'CSEN 701',
      name: 'Legacy Course',
      creditHours: 3,
      courseType: 'core',
      faculty: 'CS',
      recommendedSemester: 2,
      offeringSeason: 'Winter',
      offeringSeasons: ['Winter'],
      prerequisites: [],
    });

    const csv = Buffer.from([
      'courseCode,name,creditHours,courseType,faculty,recommendedSemester,offeringSeason,prerequisites',
      'CSEN 701,Updated Legacy Course,3,core,CS,2,Winter,',
    ].join('\n'));
    const res = await request(app)
      .post('/api/admin/courses/import')
      .set('Cookie', [`token=${adminToken}`])
      .attach('file', csv, 'legacy-update.csv');

    assert.equal(res.status, 200);
    assert.equal(res.body.data.created, 0);
    assert.equal(res.body.data.updated, 1);
    assert.equal(await Course.countDocuments({ code: 'CSEN 701' }), 1);
    const updated = await Course.findOne({ code: 'CSEN 701' }).lean();
    assert.equal(updated.name, 'Updated Legacy Course');
    assert.equal(updated.codeKey, toCodeKey('CSEN 701'));
  });

  it('re-importing the same new file creates no extra duplicates', async () => {
    await request(app)
      .post('/api/admin/courses/import')
      .set('Cookie', [`token=${adminToken}`])
      .attach('file', fixture('valid-new.csv'));
    const before = await Course.countDocuments({ codeKey: { $in: ['csen 901', 'csen 902', 'huma 901'] } });
    const res = await request(app)
      .post('/api/admin/courses/import')
      .set('Cookie', [`token=${adminToken}`])
      .attach('file', fixture('valid-new.csv'));
    assert.equal(res.status, 200);
    assert.equal(res.body.data.created, 0);
    assert.equal(res.body.data.updated, 3);
    const after = await Course.countDocuments({ codeKey: { $in: ['csen 901', 'csen 902', 'huma 901'] } });
    assert.equal(after, before);
  });

  it('missing column returns errors and writes nothing', async () => {
    const before = await Course.countDocuments();
    const res = await request(app)
      .post('/api/admin/courses/import')
      .set('Cookie', [`token=${adminToken}`])
      .attach('file', fixture('missing-column.csv'));
    assert.equal(res.status, 422);
    assert.equal(res.body.data.valid, false);
    assert.ok(res.body.data.errors.some((err) => /Missing required column/i.test(err.message)));
    const after = await Course.countDocuments();
    assert.equal(after, before);
  });

  it('imports zero rows when one row among valid rows is invalid', async () => {
    const before = await Course.countDocuments();
    const res = await request(app)
      .post('/api/admin/courses/import')
      .set('Cookie', [`token=${adminToken}`])
      .attach('file', fixture('one-invalid-among-valid.csv'));
    assert.equal(res.status, 422);
    assert.ok(res.body.data.errors.some((err) => err.row === 3 && err.column === 'creditHours'));
    const after = await Course.countDocuments();
    assert.equal(after, before);
    const leaked = await Course.findOne({ codeKey: 'csen 811' });
    assert.equal(leaked, null);
  });

  it('flags duplicate course codes on every occurrence', async () => {
    const res = await request(app)
      .post('/api/admin/courses/import/validate')
      .set('Cookie', [`token=${adminToken}`])
      .attach('file', fixture('duplicate-in-file.csv'));
    assert.equal(res.status, 200);
    assert.equal(res.body.data.valid, false);
    const dupes = res.body.data.errors.filter((err) => /Duplicate course code/i.test(err.message));
    assert.equal(dupes.length, 2);
    assert.deepEqual(dupes.map((err) => err.row).sort(), [2, 3]);
  });

  it('flags unknown prerequisite codes', async () => {
    const res = await request(app)
      .post('/api/admin/courses/import/validate')
      .set('Cookie', [`token=${adminToken}`])
      .attach('file', fixture('unknown-prerequisite.csv'));
    assert.equal(res.status, 200);
    assert.equal(res.body.data.valid, false);
    assert.ok(res.body.data.errors.some((err) => err.column === 'prerequisites' && /ZZZZ 999/.test(err.message)));
  });

  it('forbids non-admin (advisor) with 403', async () => {
    const res = await request(app)
      .post('/api/admin/courses/import/validate')
      .set('Cookie', [`token=${advisorToken}`])
      .attach('file', fixture('valid-new.csv'));
    assert.equal(res.status, 403);
  });

  it('rejects unauthenticated requests with 401', async () => {
    const res = await request(app)
      .post('/api/admin/courses/import');
    assert.equal(res.status, 401);
  });

  it('rejects a non-CSV file', async () => {
    const res = await request(app)
      .post('/api/admin/courses/import/validate')
      .set('Cookie', [`token=${adminToken}`])
      .attach('file', fixture('not-csv.txt'));
    assert.equal(res.status, 400);
    assert.match(res.body.message, /csv/i);
  });

  it('rejects an empty CSV file', async () => {
    const res = await request(app)
      .post('/api/admin/courses/import/validate')
      .set('Cookie', [`token=${adminToken}`])
      .attach('file', fixture('empty.csv'));
    assert.ok([400, 422].includes(res.status));
  });

  it('rejects an oversized upload', async () => {
    const huge = Buffer.alloc(2 * 1024 * 1024 + 8, 97);
    const res = await request(app)
      .post('/api/admin/courses/import/validate')
      .set('Cookie', [`token=${adminToken}`])
      .attach('file', huge, { filename: 'too-big.csv', contentType: 'text/csv' });
    assert.equal(res.status, 400);
    assert.match(res.body.message, /2 MB/i);
  });

  it('validate reports new vs update counts without writing', async () => {
    const before = await Course.countDocuments();
    const res = await request(app)
      .post('/api/admin/courses/import/validate')
      .set('Cookie', [`token=${adminToken}`])
      .attach('file', fixture('valid-update-existing.csv'));
    assert.equal(res.status, 200);
    assert.equal(res.body.data.valid, true);
    assert.equal(res.body.data.toUpdate, 1);
    assert.equal(res.body.data.toCreate, 0);
    const after = await Course.countDocuments();
    assert.equal(after, before);
  });
});
