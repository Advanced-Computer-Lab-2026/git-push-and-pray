import mongoose from 'mongoose';
import { env } from '../src/config/env.js';
import User from '../src/models/User.js';
import StudentProfile from '../src/models/StudentProfile.js';

async function seedRequests() {
  try {
    const uri = env.mongoUri || process.env.MONGODB_URI;
    if (!uri) throw new Error('MONGODB_URI is not defined');
    await mongoose.connect(uri);

    console.log('Fetching advisors and students...');
    const students = await StudentProfile.find({}).lean();

    if (students.length === 0) {
      console.log('No students found to update. Please run the main seed script first.');
      process.exit(0);
    }

    const requestTypes = [
      'Slot Change', 
      'Mandatory Course Removal', 
 'Extra Hours', 
      'Exit Exam', 
      'Graduation Plan'
    ];

    console.log('Assigning random pending request types to students...');
    
    const updates = students.map(student => {
      const numTypes = Math.floor(Math.random() * 4);
      const shuffled = [...requestTypes].sort(() => 0.5 - Math.random());
      const selected = shuffled.slice(0, numTypes);

      return StudentProfile.updateOne(
        { _id: student._id },
        { $set: { pendingRequestTypes: selected } }
      );
    });

    await Promise.all(updates);
    console.log(`Successfully updated ${students.length} students with pending request types.`);
    process.exit(0);
  } catch (err) {
    console.error('Seed requests error:', err);
    process.exit(1);
  }
}

seedRequests();
