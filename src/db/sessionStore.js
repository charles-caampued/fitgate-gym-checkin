/**
 * express-session store backed by the app's SQLite database.
 * Sessions survive process restarts on the same disk (on Render free tier the
 * disk itself is ephemeral, so everyone is logged out on restart — see README).
 */
function createSessionStore(session, getDb) {
  const { Store } = session;

  class SqliteSessionStore extends Store {
    constructor({ ttlMs = 8 * 60 * 60 * 1000, pruneEveryMs = 15 * 60 * 1000 } = {}) {
      super();
      this.ttlMs = ttlMs;
      if (pruneEveryMs > 0) {
        this.pruneTimer = setInterval(() => this.prune(), pruneEveryMs);
        this.pruneTimer.unref();
      }
    }

    expiryOf(sess) {
      const cookieExpiry = sess && sess.cookie && sess.cookie.expires ? new Date(sess.cookie.expires).getTime() : null;
      return cookieExpiry || Date.now() + this.ttlMs;
    }

    get(sid, cb) {
      try {
        const row = getDb().prepare('SELECT sess, expires_at FROM sessions WHERE sid = ?').get(sid);
        if (!row) return cb(null, null);
        if (row.expires_at <= Date.now()) {
          this.destroy(sid, () => {});
          return cb(null, null);
        }
        return cb(null, JSON.parse(row.sess));
      } catch (err) {
        return cb(err);
      }
    }

    set(sid, sess, cb = () => {}) {
      try {
        getDb()
          .prepare(
            `INSERT INTO sessions (sid, sess, expires_at) VALUES (?, ?, ?)
             ON CONFLICT (sid) DO UPDATE SET sess = excluded.sess, expires_at = excluded.expires_at`,
          )
          .run(sid, JSON.stringify(sess), this.expiryOf(sess));
        cb(null);
      } catch (err) {
        cb(err);
      }
    }

    touch(sid, sess, cb = () => {}) {
      try {
        getDb().prepare('UPDATE sessions SET expires_at = ? WHERE sid = ?').run(this.expiryOf(sess), sid);
        cb(null);
      } catch (err) {
        cb(err);
      }
    }

    destroy(sid, cb = () => {}) {
      try {
        getDb().prepare('DELETE FROM sessions WHERE sid = ?').run(sid);
        cb(null);
      } catch (err) {
        cb(err);
      }
    }

    /** Remove every session of one user (used when an account is suspended or its password changes). */
    destroyForUser(userId, exceptSid = null) {
      const rows = getDb().prepare('SELECT sid, sess FROM sessions').all();
      const del = getDb().prepare('DELETE FROM sessions WHERE sid = ?');
      for (const row of rows) {
        if (row.sid === exceptSid) continue;
        try {
          if (JSON.parse(row.sess).userId === userId) del.run(row.sid);
        } catch (_) {
          /* corrupt row: ignore */
        }
      }
    }

    prune() {
      try {
        getDb().prepare('DELETE FROM sessions WHERE expires_at <= ?').run(Date.now());
      } catch (_) {
        /* database closed during shutdown */
      }
    }
  }

  return SqliteSessionStore;
}

export { createSessionStore };
