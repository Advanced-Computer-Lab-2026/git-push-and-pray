GitHub Team Ground Rules



This document contains the rules that everyone on the team should follow when working on this repository.



The goal is to keep the codebase organized, reduce merge conflicts, make Pull Requests easy to review, and ensure that everyone can work on the project without interfering with each other.



⸻



**1. Never Work Directly on main**



Do not make changes directly on the main branch.



The main branch should always contain code that is considered stable and integrated.



All development must happen on separate branches.



❌ Don’t do this:



git checkout main

\# Make changes

git add .

git commit

git push



✅ Do this instead:



git checkout main

git pull

git checkout -b feature/login-page



Make your changes on the new branch, then create a Pull Request when you’re finished.



⸻



**2. One Feature / Requirement = One Branch**



Every feature, requirement, bug fix, or independent task should have its own branch.



Do not create one giant branch containing multiple unrelated features.



Example



If you are assigned:



\* Login page

\* Registration page

\* Forgot password

\* Profile page



These should be separate branches:



feature/login-page

feature/registration-page

feature/forgot-password

feature/profile-page



❌ Avoid:



feature/user-stuff



where you implement all four features in one branch.



This makes Pull Requests harder to review and increases the possibility of merge conflicts.



⸻



**3. Create Your Branch From the Latest main**



Before starting a new task, make sure your local main is up to date.



git checkout main

git pull

git checkout -b feature/your-feature-name



This ensures that your branch starts from the latest version of the project.



⸻



**4. Branch Naming Convention**



Use descriptive branch names.



Recommended format:



feature/feature-name

bugfix/bug-description

hotfix/critical-fix

refactor/what-is-being-refactored



Examples:



feature/user-login

feature/project-upload

feature/admin-dashboard

bugfix/login-validation

bugfix/profile-image-error

refactor/authentication-service



Avoid names such as:



test

new

branch1

ziad

final

final-final

my-branch



The branch name should tell everyone what is being worked on.



⸻



**5. Keep Branches Focused**



A branch should have one purpose.



If you are working on:



feature/login-page



don’t suddenly modify the navbar, database structure, admin dashboard, and unrelated UI in the same branch.



If you discover another issue while working, create a separate branch for it unless it is directly required for the current feature.



This makes Pull Requests smaller and easier to understand.



⸻



**6. Commit Frequently**



Do not work for several days and then make one enormous commit.



Make commits whenever you complete a meaningful piece of work.



Good:



Add login form

Add login validation

Connect login API

Handle login errors



Bad:



finished everything



Commits should describe what changed.



⸻



**7. Write Clear Commit Messages**



Use short, descriptive commit messages.



Recommended format:



Add user login validation

Fix project upload error

Update admin dashboard

Create project details page

Remove duplicate API request



Avoid:



update

fix

changes

stuff

final

asdfgh



Someone should be able to understand what a commit does without opening the code.



⸻



**8. Pull Before You Push**



Before pushing your branch, make sure you are working with the latest relevant code.



At minimum:



git checkout main

git pull



Then update your feature branch appropriately before creating your Pull Request.



The purpose is to reduce situations where your branch is significantly behind the current project.



⸻



**9. Do Not Automatically Merge Your Own Pull Request**



Creating a Pull Request does not mean you should immediately merge it yourself.



The general workflow is:



Create Branch

&#x20;     ↓

Develop Feature

&#x20;     ↓

Commit Changes

&#x20;     ↓

Push Branch

&#x20;     ↓

Create Pull Request

&#x20;     ↓

Code Review

&#x20;     ↓

Fix Review Comments

&#x20;     ↓

Approval

&#x20;     ↓

Merge



Another teammate should review the Pull Request before it is merged.



⸻



**10. Pull Requests Should Be Focused**



A Pull Request should normally correspond to one feature, requirement, or bug fix.



For example:



PR #15 — Add User Login



should contain changes related to user login.



Avoid a Pull Request such as:



PR #16 — Login + Dashboard + Database + Random Fixes



Large, unrelated Pull Requests are much harder to review and much more likely to introduce problems.



⸻



**11. Explain Your Pull Request**



Every Pull Request should have a useful description.



Include:



What did you change?



Implemented the user login page and connected it to the authentication API.



What requirement does it satisfy?



Satisfies Requirement #3: User Authentication.



Anything the reviewer should know?



The API endpoint currently uses the development server.



The reviewer should not have to guess what your Pull Request is supposed to accomplish.



⸻



**12. Do Not Upload Unnecessary Files**



Do not commit generated files, IDE-specific files, build files, secrets, or personal configuration files unless the project specifically requires them.



Examples of things that generally should not be pushed:



.env

API keys

Passwords

IDE configuration

Temporary files

Build output

Personal test files



Use .gitignore appropriately.



Never commit passwords, API keys, tokens, or other secrets to GitHub.



⸻



**13. Do Not Modify Someone Else’s Work Without Communication**



If another teammate is currently working on a file or feature, don’t make major changes to their work without discussing it with them.



Before making changes that could affect another person’s work:



Communicate first.



This is especially important for shared files such as:



database files

routing/navigation files

global configuration

shared components

API services



⸻



**14. Avoid Unnecessary Changes**



When working on a feature, don’t modify unrelated code just because you noticed something you don’t like.



For example, if you are implementing:



feature/project-upload



don’t also reformat 15 unrelated files.



Unnecessary changes make Pull Requests harder to review and increase the chance of merge conflicts.



⸻



**15. Resolve Your Own Merge Conflicts**



If Git reports a merge conflict in your branch, do not simply delete someone’s changes or choose a version randomly.



Understand the conflict first.



If you’re unsure:



1\. Stop.

2\. Check what both versions are doing.

3\. Ask the person who wrote the conflicting code.

4\. Resolve the conflict.

5\. Test the affected functionality.

6\. Commit the resolution.



When in doubt, communicate before resolving a conflict blindly.



⸻



**16. Always Test Before Creating a Pull Request**



Before opening a Pull Request:



\* Make sure the project builds/runs.

\* Test the feature you implemented.

\* Make sure you didn’t break existing functionality.

\* Check that you didn’t accidentally commit unrelated files.

\* Review your own changes before asking someone else to review them.



A Pull Request should not be the first time you look at your own changes.



⸻



**17. Review Your Own Changes**



Before creating a Pull Request, check:



git status

git diff



Make sure you understand everything that is going to be committed.



Ask yourself:



\* Did I modify files I shouldn’t have?

\* Did I accidentally leave debugging code?

\* Did I leave console prints/logs?

\* Did I commit credentials?

\* Did I modify unrelated code?

\* Does the project still work?



⸻



**18. Keep Your Branch Up to Date**



Branches that remain open for a long time can become difficult to merge.



If main has received significant changes while you’re working, update your branch periodically.



This reduces the size and complexity of future merge conflicts.



⸻



**19. Don’t Force Push Unless You Know Exactly Why**



Avoid:



git push --force



especially on shared branches.



Force pushing can overwrite remote history and potentially remove someone else’s work.



If you believe a force push is necessary, ask the team first.



⸻



**20. Never Delete or Rename Important Branches Without Communication**



Don’t delete or rename branches that another teammate may still be using.



Especially avoid modifying:



main

development

other teammate's active branches



without communicating with the team.



⸻



**21. Pull Requests Are for Code Review, Not Just Merging**



A Pull Request should be treated as a discussion and review point.



Reviewers can:



\* Ask questions

\* Request changes

\* Point out bugs

\* Suggest improvements

\* Approve the code



The person who created the Pull Request is responsible for addressing relevant review comments.



⸻



**22. Don’t Take Review Comments Personally**



Code review is about improving the project, not criticizing the person.



If someone comments:



“This should be moved into a separate function.”



That means the code needs improvement, not that the person who wrote it is bad at programming.



Everyone on the team is expected to review and be reviewed.



⸻



**23. Communicate Before Working on High-Conflict Areas**



Some files are more likely to cause conflicts because many people need to modify them.



Examples:



main.dart

routes

global configuration

database configuration

shared UI components

package/dependency files



If you need to make significant changes to a shared file, communicate with the team first.



⸻



**24. Don’t Commit Broken Code to main**



The main branch should always represent a usable version of the project.



Do not merge code that:



\* Doesn’t compile

\* Crashes immediately

\* Contains unresolved conflicts

\* Breaks existing major functionality

\* Contains unfinished work



If a feature isn’t finished, keep it on its feature branch.



⸻



**25. Recommended Workflow**



For almost every task, follow this workflow:



Step 1 — Get the latest code



git checkout main

git pull



Step 2 — Create a branch



git checkout -b feature/your-feature-name



Step 3 — Work on your feature



Make your changes.



Step 4 — Check your changes



git status

git diff



Step 5 — Commit



git add .

git commit -m "Add project upload functionality"



Step 6 — Push



git push -u origin feature/your-feature-name



Step 7 — Open a Pull Request



Create a Pull Request from:



your-feature-branch → main



Step 8 — Code Review



A teammate reviews the changes.



Step 9 — Fix requested changes



Make additional commits on the same branch if necessary.



Step 10 — Merge



Once the Pull Request is approved and tested, merge it into main.



Step 11 — Clean up



After the branch is no longer needed, delete it.



⸻



**26. Golden Rules**



If you remember nothing else, remember these:



1\. Never work directly on main.



2\. One feature/requirement = one branch.



3\. Keep branches focused.



4\. Make meaningful commits.



5\. Push your branch, not main.



6\. Every feature should go through a Pull Request.



7\. Review before merging.



8\. Test before creating a Pull Request.



9\. Never commit passwords, API keys, or secrets.



10\. If you’re unsure about Git, ask before running commands that could affect someone else’s work.



⸻



When in doubt:



Communicate → Create a focused branch → Make focused commits → Open a Pull Request → Review → Merge.

