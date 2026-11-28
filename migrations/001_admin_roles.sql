-- Additive migration for existing PostgreSQL databases.
ALTER TABLE users ADD COLUMN IF NOT EXISTS role VARCHAR(20) NOT NULL DEFAULT 'trader';
ALTER TABLE users ADD COLUMN IF NOT EXISTS is_active BOOLEAN NOT NULL DEFAULT TRUE;

-- After creating your own account, promote ONLY your own trusted account:
-- UPDATE users SET role = 'admin' WHERE email = 'YOUR-ADMIN-EMAIL';
