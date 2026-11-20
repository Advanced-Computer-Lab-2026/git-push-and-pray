import dotenv from 'dotenv';
import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import User from './src/models/User.js'; // The .js extension is required in ESM

dotenv.config();

async function updateAllPasswords() {
    try {
        await mongoose.connect("mongodb+srv://ziadhanyeid_db_user:QjxMl2PgWHoyqQOR@aclproject.u7qrc2g.mongodb.net/?appName=Aclproject");
        console.log('Connected to database...');

        const hashedPassword = await bcrypt.hash('password123', 10);

        const result = await User.updateMany(
            {},
            { $set: { passwordHash: hashedPassword } }
        );

        console.log(`Success! Updated ${result.modifiedCount} user accounts.`);
    } catch (error) {
        console.error('Error updating database:', error);
    } finally {
        await mongoose.connection.close();
        process.exit(0);
    }
}

updateAllPasswords();