import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import User from '../models/User.js';
import StudentProfile from '../models/StudentProfile.js';
import { ROLES } from '../constants/roles.js';
import { env } from '../config/env.js';

export async function seedUsers() {
  console.log('Connecting to MongoDB for seeding...');
  await mongoose.connect(env.mongoUri);

  const defaultPassword = 'Password123!';
  const passwordHash = await bcrypt.hash(defaultPassword, 10);

  // Clear existing users to provide a clean state
  await User.deleteMany({});
  await StudentProfile.deleteMany({});

  console.log('Seeding initial test users for all GUC roles...');

  // 1. Create Advisor
  const advisor = await User.create({
    fullName: 'Dr. Sherif Advisor',
    email: 'dr.sherif@guc.edu.eg',
    role: ROLES.ADVISOR,
    accountStatus: 'active',
    passwordHash,
  });

  // 2. Create Coordinator
  await User.create({
    fullName: 'Dr. Mona Coordinator',
    email: 'dr.mona@guc.edu.eg',
    role: ROLES.COORDINATOR,
    accountStatus: 'active',
    passwordHash,
  });

  // 3. Create Administrator
  await User.create({
    fullName: 'Eng. Admin GUC',
    email: 'admin.guc@guc.edu.eg',
    role: ROLES.ADMINISTRATOR,
    accountStatus: 'active',
    passwordHash,
  });

  // 4. Create Normal Student
  const normalStudent = await User.create({
    fullName: 'Karim Normal Student',
    email: 'karim.normal@student.guc.edu.eg',
    role: ROLES.NORMAL_STUDENT,
    accountStatus: 'active',
    passwordHash,
  });

  await StudentProfile.create({
    user: normalStudent._id,
    studentId: '55-12345',
    studentType: 'Normal',
    major: 'Computer Science & Engineering (CSEN)',
    currentSemester: 4,
    academicStanding: 'Good Standing',
    advisor: advisor._id,
  });

  // 5. Create Advising Student
  const advisingStudent = await User.create({
    fullName: 'Nour Advising Student',
    email: 'nour.advising@student.guc.edu.eg',
    role: ROLES.ADVISING_STUDENT,
    accountStatus: 'active',
    passwordHash,
  });

  await StudentProfile.create({
    user: advisingStudent._id,
    studentId: '55-67890',
    studentType: 'Advising',
    major: 'Digital Media Engineering & Technology (DMET)',
    currentSemester: 6,
    academicStanding: 'Academic Probation / Advising',
    advisor: advisor._id,
  });

  // 6. Create Inactive Student (to test Account Status acceptance criterion)
  await User.create({
    fullName: 'Tarek Inactive Student',
    email: 'tarek.inactive@student.guc.edu.eg',
    role: ROLES.NORMAL_STUDENT,
    accountStatus: 'inactive',
    passwordHash,
  });

  console.log('✅ Successfully seeded users with password: ' + defaultPassword);
  console.log('Accounts:');
  console.log(' - Normal Student:    karim.normal@student.guc.edu.eg (active)');
  console.log(' - Advising Student:  nour.advising@student.guc.edu.eg (active)');
  console.log(' - Inactive Student:  tarek.inactive@student.guc.edu.eg (inactive)');
  console.log(' - Advisor:           dr.sherif@guc.edu.eg (active)');
  console.log(' - Coordinator:       dr.mona@guc.edu.eg (active)');
  console.log(' - Administrator:     admin.guc@guc.edu.eg (active)');

  await mongoose.disconnect();
}

// Allow direct CLI execution: node src/scripts/seedUsers.js
if (process.argv[1]?.endsWith('seedUsers.js')) {
  seedUsers().catch((err) => {
    console.error('Seeding failed:', err);
    process.exit(1);
  });
}
