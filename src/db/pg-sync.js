const { Pool } = require("pg");

function isSqlConfigured() {
  return Boolean(
    process.env.SQL_HOST &&
      process.env.SQL_USER &&
      process.env.SQL_PASSWORD &&
      process.env.SQL_DB_NAME
  );
}

function getPool() {
  if (!global._campusSqlPool) {
    global._campusSqlPool = new Pool({
      host: process.env.SQL_HOST,
      user: process.env.SQL_USER,
      password: process.env.SQL_PASSWORD,
      database: process.env.SQL_DB_NAME,
      max: 10,
      connectionTimeoutMillis: 15000,
    });

    global._campusSqlPool.on("error", (err) => {
      console.error("Unexpected error on idle SQL pool client:", err);
    });
  }
  return global._campusSqlPool;
}

function toTimestamp(val) {
  if (!val) return new Date();
  const d = new Date(val);
  return Number.isNaN(d.getTime()) ? new Date() : d;
}

function safeId(rec, fallbackPrefix, idx) {
  if (rec && rec.id !== undefined && rec.id !== null && String(rec.id).trim() !== "") {
    return String(rec.id).trim();
  }
  return `${fallbackPrefix}_${Date.now()}_${idx}`;
}

async function loadAllFromSql() {
  if (!isSqlConfigured()) return null;
  try {
    const pool = getPool();
    const [
      usersRes,
      itemsRes,
      claimsRes,
      messagesRes,
      feedbacksRes,
      queriesRes,
      logsRes,
    ] = await Promise.all([
      pool.query("SELECT data FROM users ORDER BY created_at ASC"),
      pool.query("SELECT data FROM items ORDER BY created_at DESC"),
      pool.query("SELECT data FROM claims ORDER BY created_at DESC"),
      pool.query("SELECT data FROM messages ORDER BY created_at ASC"),
      pool.query("SELECT data FROM feedbacks ORDER BY created_at DESC"),
      pool.query("SELECT data FROM queries ORDER BY created_at DESC"),
      pool.query("SELECT data FROM activity_logs ORDER BY created_at DESC LIMIT 500"),
    ]);

    return {
      users: usersRes.rows.map((r) => r.data).filter(Boolean),
      items: itemsRes.rows.map((r) => r.data).filter(Boolean),
      claims: claimsRes.rows.map((r) => r.data).filter(Boolean),
      messages: messagesRes.rows.map((r) => r.data).filter(Boolean),
      feedbacks: feedbacksRes.rows.map((r) => r.data).filter(Boolean),
      queries: queriesRes.rows.map((r) => r.data).filter(Boolean),
      activityLogs: logsRes.rows.map((r) => r.data).filter(Boolean),
    };
  } catch (error) {
    console.error("PostgreSQL load failed:", error);
    throw new Error("Database query failed. Please try again later.", { cause: error });
  }
}

async function syncTableRows(client, tableName, ids) {
  if (!ids.length) {
    await client.query(`DELETE FROM ${tableName}`);
  } else {
    await client.query(`DELETE FROM ${tableName} WHERE id <> ALL($1::text[])`, [ids]);
  }
}

async function saveAllToSql(store) {
  if (!isSqlConfigured()) return false;
  const pool = getPool();
  const client = await pool.connect();
  try {
    await client.query("BEGIN");

    const users = Array.isArray(store.users) ? store.users : [];
    const userIds = [];
    for (let i = 0; i < users.length; i++) {
      const u = users[i];
      if (!u || !u.email) continue;
      const id = safeId(u, "usr", i);
      u.id = id;
      userIds.push(id);
      const email = String(u.email).trim().toLowerCase();
      const uid = u.firebaseUid ? String(u.firebaseUid).trim() : null;
      await client.query(
        `INSERT INTO users (
          id, uid, email, prn, roll_no, first_name, middle_name, last_name, name,
          college_name, country, state, city, mobile_no, department, academic_year,
          password_hash, role, reward_points, data, created_at, updated_at
        ) VALUES (
          $1, $2, $3, $4, $5, $6, $7, $8, $9,
          $10, $11, $12, $13, $14, $15, $16,
          $17, $18, $19, $20::jsonb, $21, NOW()
        )
        ON CONFLICT (id) DO UPDATE SET
          uid = EXCLUDED.uid,
          email = EXCLUDED.email,
          prn = EXCLUDED.prn,
          roll_no = EXCLUDED.roll_no,
          first_name = EXCLUDED.first_name,
          middle_name = EXCLUDED.middle_name,
          last_name = EXCLUDED.last_name,
          name = EXCLUDED.name,
          college_name = EXCLUDED.college_name,
          country = EXCLUDED.country,
          state = EXCLUDED.state,
          city = EXCLUDED.city,
          mobile_no = EXCLUDED.mobile_no,
          department = EXCLUDED.department,
          academic_year = EXCLUDED.academic_year,
          password_hash = EXCLUDED.password_hash,
          role = EXCLUDED.role,
          reward_points = EXCLUDED.reward_points,
          data = EXCLUDED.data,
          updated_at = NOW()`,
        [
          id,
          uid,
          email,
          String(u.prn || ""),
          String(u.rollNo || ""),
          String(u.firstName || ""),
          String(u.middleName || ""),
          String(u.lastName || ""),
          String(u.name || ""),
          String(u.collegeName || ""),
          String(u.country || ""),
          String(u.state || ""),
          String(u.city || ""),
          String(u.mobileNo || ""),
          String(u.department || ""),
          String(u.year || u.academicYear || ""),
          String(u.passwordHash || ""),
          String(u.role || "STUDENT"),
          Number(u.rewardPoints) || 0,
          JSON.stringify(u),
          toTimestamp(u.createdAt),
        ]
      );
    }
    await syncTableRows(client, "users", userIds);

    const items = Array.isArray(store.items) ? store.items : [];
    const itemIds = [];
    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      if (!it) continue;
      const id = safeId(it, "itm", i);
      it.id = id;
      itemIds.push(id);
      await client.query(
        `INSERT INTO items (
          id, type, status, item_name, category, location, reported_by_id, data, created_at, updated_at
        ) VALUES (
          $1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9, NOW()
        )
        ON CONFLICT (id) DO UPDATE SET
          type = EXCLUDED.type,
          status = EXCLUDED.status,
          item_name = EXCLUDED.item_name,
          category = EXCLUDED.category,
          location = EXCLUDED.location,
          reported_by_id = EXCLUDED.reported_by_id,
          data = EXCLUDED.data,
          updated_at = NOW()`,
        [
          id,
          String(it.type || "LOST"),
          String(it.status || "OPEN"),
          String(it.itemName || ""),
          String(it.category || ""),
          String(it.location || ""),
          String(it.reportedById || it.ownerId || it.userId || ""),
          JSON.stringify(it),
          toTimestamp(it.createdAt),
        ]
      );
    }
    await syncTableRows(client, "items", itemIds);

    const claims = Array.isArray(store.claims) ? store.claims : [];
    const claimIds = [];
    for (let i = 0; i < claims.length; i++) {
      const c = claims[i];
      if (!c) continue;
      const id = safeId(c, "clm", i);
      c.id = id;
      claimIds.push(id);
      await client.query(
        `INSERT INTO claims (
          id, item_id, claimant_id, status, data, created_at, updated_at
        ) VALUES (
          $1, $2, $3, $4, $5::jsonb, $6, NOW()
        )
        ON CONFLICT (id) DO UPDATE SET
          item_id = EXCLUDED.item_id,
          claimant_id = EXCLUDED.claimant_id,
          status = EXCLUDED.status,
          data = EXCLUDED.data,
          updated_at = NOW()`,
        [
          id,
          String(c.itemId || ""),
          String(c.claimantId || c.userId || ""),
          String(c.status || "PENDING"),
          JSON.stringify(c),
          toTimestamp(c.createdAt),
        ]
      );
    }
    await syncTableRows(client, "claims", claimIds);

    const messages = Array.isArray(store.messages) ? store.messages : [];
    const messageIds = [];
    for (let i = 0; i < messages.length; i++) {
      const m = messages[i];
      if (!m) continue;
      const id = safeId(m, "msg", i);
      m.id = id;
      messageIds.push(id);
      await client.query(
        `INSERT INTO messages (id, sender_id, receiver_id, data, created_at)
         VALUES ($1, $2, $3, $4::jsonb, $5)
         ON CONFLICT (id) DO UPDATE SET
           sender_id = EXCLUDED.sender_id,
           receiver_id = EXCLUDED.receiver_id,
           data = EXCLUDED.data`,
        [
          id,
          String(m.senderId || m.userId || ""),
          String(m.receiverId || ""),
          JSON.stringify(m),
          toTimestamp(m.createdAt),
        ]
      );
    }
    await syncTableRows(client, "messages", messageIds);

    const feedbacks = Array.isArray(store.feedbacks) ? store.feedbacks : [];
    const feedbackIds = [];
    for (let i = 0; i < feedbacks.length; i++) {
      const f = feedbacks[i];
      if (!f) continue;
      const id = safeId(f, "fb", i);
      f.id = id;
      feedbackIds.push(id);
      await client.query(
        `INSERT INTO feedbacks (id, visibility, user_id, data, created_at)
         VALUES ($1, $2, $3, $4::jsonb, $5)
         ON CONFLICT (id) DO UPDATE SET
           visibility = EXCLUDED.visibility,
           user_id = EXCLUDED.user_id,
           data = EXCLUDED.data`,
        [
          id,
          String(f.visibility || "OWNER_ONLY"),
          String(f.userId || f.authorId || ""),
          JSON.stringify(f),
          toTimestamp(f.createdAt),
        ]
      );
    }
    await syncTableRows(client, "feedbacks", feedbackIds);

    const queries = Array.isArray(store.queries) ? store.queries : [];
    const queryIds = [];
    for (let i = 0; i < queries.length; i++) {
      const q = queries[i];
      if (!q) continue;
      const id = safeId(q, "qry", i);
      q.id = id;
      queryIds.push(id);
      await client.query(
        `INSERT INTO queries (id, visibility, user_id, data, created_at)
         VALUES ($1, $2, $3, $4::jsonb, $5)
         ON CONFLICT (id) DO UPDATE SET
           visibility = EXCLUDED.visibility,
           user_id = EXCLUDED.user_id,
           data = EXCLUDED.data`,
        [
          id,
          String(q.visibility || "OWNER_ONLY"),
          String(q.userId || q.authorId || ""),
          JSON.stringify(q),
          toTimestamp(q.createdAt),
        ]
      );
    }
    await syncTableRows(client, "queries", queryIds);

    const activityLogs = (Array.isArray(store.activityLogs) ? store.activityLogs : []).slice(0, 500);
    const logIds = [];
    for (let i = 0; i < activityLogs.length; i++) {
      const log = activityLogs[i];
      if (!log) continue;
      const id = safeId(log, "act", i);
      log.id = id;
      logIds.push(id);
      await client.query(
        `INSERT INTO activity_logs (
          id, action, actor_id, actor_email, target_type, target_id, summary, data, created_at
        ) VALUES (
          $1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9
        )
        ON CONFLICT (id) DO UPDATE SET
          action = EXCLUDED.action,
          actor_id = EXCLUDED.actor_id,
          actor_email = EXCLUDED.actor_email,
          target_type = EXCLUDED.target_type,
          target_id = EXCLUDED.target_id,
          summary = EXCLUDED.summary,
          data = EXCLUDED.data`,
        [
          id,
          String(log.action || "ACTIVITY"),
          String(log.actorId || ""),
          String(log.actorEmail || ""),
          String(log.targetType || ""),
          String(log.targetId || ""),
          String(log.summary || "").slice(0, 400),
          JSON.stringify(log),
          toTimestamp(log.createdAt),
        ]
      );
    }
    await syncTableRows(client, "activity_logs", logIds);

    await client.query("COMMIT");
    return true;
  } catch (error) {
    try {
      await client.query("ROLLBACK");
    } catch {
      // ignore rollback failure
    }
    console.error("PostgreSQL sync transaction failed:", error);
    throw new Error("Database save failed. Please try again later.", { cause: error });
  } finally {
    client.release();
  }
}

module.exports = {
  isSqlConfigured,
  getPool,
  loadAllFromSql,
  saveAllToSql,
};
