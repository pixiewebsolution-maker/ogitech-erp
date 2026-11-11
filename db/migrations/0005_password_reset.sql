-- Administrator-issued passwords are temporary: the user must choose their own before using the system.
-- password_reset_at records when an administrator last issued a password, so "password changed" can be verified
-- (account.updatedAt must be later than this timestamp) instead of trusting the client.
alter table profiles add column password_reset_at timestamptz;
