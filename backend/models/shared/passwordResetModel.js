const db = require('../../config/db');

exports.ensureTable = async () => {
  await db.execute(`
    CREATE TABLE IF NOT EXISTS password_reset_codes (
      id INT AUTO_INCREMENT PRIMARY KEY,
      user_id INT NOT NULL,
      code_hash CHAR(64) NOT NULL,
      code_expires_at DATETIME NOT NULL,
      attempts TINYINT UNSIGNED NOT NULL DEFAULT 0,
      verified_at DATETIME NULL,
      reset_token_hash CHAR(64) NULL,
      reset_token_expires_at DATETIME NULL,
      used_at DATETIME NULL,
      created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      INDEX idx_password_reset_user_created (user_id, created_at),
      INDEX idx_password_reset_expiry (code_expires_at)
    ) ENGINE=InnoDB
  `);
};

exports.createCode = async (userId, codeHash) => {
  await exports.ensureTable();
  const connection = await db.getConnection();
  try {
    await connection.beginTransaction();
    const [users] = await connection.execute(
      'SELECT id FROM users WHERE id = ? FOR UPDATE',
      [userId]
    );
    if (!users[0]) {
      await connection.commit();
      return null;
    }

    const [[recent]] = await connection.execute(
      `SELECT
         COUNT(*) AS requests_this_hour,
         MAX(created_at >= DATE_SUB(NOW(), INTERVAL 5 SECOND)) AS requested_in_last_five_seconds
       FROM password_reset_codes
       WHERE user_id = ? AND created_at >= DATE_SUB(NOW(), INTERVAL 1 HOUR)`,
      [userId]
    );
    if (Number(recent.requests_this_hour) >= 5 || Number(recent.requested_in_last_five_seconds) === 1) {
      await connection.commit();
      return null;
    }

    await connection.execute(
      `UPDATE password_reset_codes SET used_at = NOW()
       WHERE user_id = ? AND used_at IS NULL`,
      [userId]
    );
    const [result] = await connection.execute(
      `INSERT INTO password_reset_codes (user_id, code_hash, code_expires_at)
       VALUES (?, ?, DATE_ADD(NOW(), INTERVAL 10 MINUTE))`,
      [userId, codeHash]
    );
    await connection.commit();
    return result.insertId;
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
};

exports.invalidate = async id => {
  await db.execute(
    'UPDATE password_reset_codes SET used_at = NOW() WHERE id = ? AND used_at IS NULL',
    [id]
  );
};

exports.verifyCode = async (userId, codeHash, resetTokenHash) => {
  await exports.ensureTable();
  const connection = await db.getConnection();
  try {
    await connection.beginTransaction();
    const [rows] = await connection.execute(
      `SELECT id, code_hash, attempts, code_expires_at <= NOW() AS expired
       FROM password_reset_codes
       WHERE user_id = ? AND verified_at IS NULL AND used_at IS NULL
       ORDER BY id DESC LIMIT 1 FOR UPDATE`,
      [userId]
    );
    const resetCode = rows[0];
    if (!resetCode || Number(resetCode.expired) || Number(resetCode.attempts) >= 5) {
      if (resetCode) {
        await connection.execute(
          'UPDATE password_reset_codes SET used_at = NOW() WHERE id = ?',
          [resetCode.id]
        );
      }
      await connection.commit();
      return false;
    }

    const storedHash = Buffer.from(resetCode.code_hash, 'hex');
    const submittedHash = Buffer.from(codeHash, 'hex');
    const matches = storedHash.length === submittedHash.length &&
      require('crypto').timingSafeEqual(storedHash, submittedHash);
    if (!matches) {
      const attempts = Number(resetCode.attempts) + 1;
      await connection.execute(
        `UPDATE password_reset_codes
         SET attempts = ?, used_at = IF(? >= 5, NOW(), used_at)
         WHERE id = ?`,
        [attempts, attempts, resetCode.id]
      );
      await connection.commit();
      return false;
    }

    await connection.execute(
      `UPDATE password_reset_codes
       SET verified_at = NOW(), reset_token_hash = ?,
           reset_token_expires_at = DATE_ADD(NOW(), INTERVAL 10 MINUTE)
       WHERE id = ?`,
      [resetTokenHash, resetCode.id]
    );
    await connection.commit();
    return true;
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
};

exports.resetPassword = async (userId, resetTokenHash, passwordHash) => {
  await exports.ensureTable();
  const connection = await db.getConnection();
  try {
    await connection.beginTransaction();
    const [rows] = await connection.execute(
      `SELECT id FROM password_reset_codes
       WHERE user_id = ? AND reset_token_hash = ? AND verified_at IS NOT NULL
         AND reset_token_expires_at > NOW() AND used_at IS NULL
       ORDER BY id DESC LIMIT 1 FOR UPDATE`,
      [userId, resetTokenHash]
    );
    if (!rows[0]) {
      await connection.commit();
      return false;
    }

    await connection.execute(
      `UPDATE users
       SET password_hash = ?, password_set_at = NOW(), must_change_password = 0
       WHERE id = ?`,
      [passwordHash, userId]
    );
    await connection.execute(
      `UPDATE password_reset_codes SET used_at = NOW()
       WHERE user_id = ? AND used_at IS NULL`,
      [userId]
    );
    await connection.commit();
    return true;
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
};