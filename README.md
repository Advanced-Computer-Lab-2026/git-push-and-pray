# git-push-and-pray

## Requirement 58: View advising preferences

The advising lookup at `/advising` retrieves a student's submitted scheduling
preferences for a selected academic term. It uses stored student and preference
records; no sample or dummy records are provided.

The API endpoint is
`GET /api/advising/students/:studentId/preferences?termId=:termId`. Access is
limited to authenticated Advisors and Coordinators. Each preference is returned
in priority order with its days, time ranges, groups, requested days off, and
optional note, along with the last-updated timestamp.
