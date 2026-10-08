import test from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import app from '../src/app.js';

const adminLogin = async () => {
  const response = await request(app)
    .post('/api/auth/login')
    .send({ email: 'admin@guc.edu.eg', password: 'password123' });

  assert.equal(response.status, 200);
  return response.body.data.token;
};

test('Coordinator can list students and filter by search criteria', async () => {
  const coordinatorLogin = await request(app)
    .post('/api/auth/login')
    .send({ email: 'coordinator@guc.edu.eg', password: 'password123' });

  assert.equal(coordinatorLogin.status, 200);

  const listResponse = await request(app)
    .get('/api/students')
    .set('Authorization', `Bearer ${coordinatorLogin.body.data.token}`)
    .query({ search: '2023' });

  assert.equal(listResponse.status, 200);
  assert.equal(listResponse.body.success, true);
  assert.ok(Array.isArray(listResponse.body.data.items));
  assert.ok(listResponse.body.data.items.some((student) => student.studentId.includes('2023')));
});

test('Advising Student and advisor cannot access the student directory', async () => {
  const advisingLogin = await request(app)
    .post('/api/auth/login')
    .send({ email: 'advising.student@guc.edu.eg', password: 'password123' });

  assert.equal(advisingLogin.status, 200);

  const unsuccessful = await request(app)
    .get('/api/students')
    .set('Authorization', `Bearer ${advisingLogin.body.data.token}`);

  assert.equal(unsuccessful.status, 403);

  const advisorLogin = await request(app)
    .post('/api/auth/login')
    .send({ email: 'advisor@guc.edu.eg', password: 'password123' });

  const advisorResponse = await request(app)
    .get('/api/students')
    .set('Authorization', `Bearer ${advisorLogin.body.data.token}`);

  assert.equal(advisorResponse.status, 403);
});

test('Inactive accounts cannot log in and admin can reactivate the account', async () => {
  const adminToken = await adminLogin();

  const deactivateResponse = await request(app)
    .patch('/api/users/normal-student-1/account-status')
    .set('Authorization', `Bearer ${adminToken}`)
    .send({ accountStatus: 'inactive' });

  assert.equal(deactivateResponse.status, 200);

  const loginResponse = await request(app)
    .post('/api/auth/login')
    .send({ email: 'normal.student@guc.edu.eg', password: 'password123' });

  assert.equal(loginResponse.status, 401);

  const reactivateResponse = await request(app)
    .patch('/api/users/normal-student-1/account-status')
    .set('Authorization', `Bearer ${adminToken}`)
    .send({ accountStatus: 'active' });

  assert.equal(reactivateResponse.status, 200);

  const relogin = await request(app)
    .post('/api/auth/login')
    .send({ email: 'normal.student@guc.edu.eg', password: 'password123' });

  assert.equal(relogin.status, 200);
});
