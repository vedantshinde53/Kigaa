import { DatabaseSync } from 'node:sqlite';

/**
 * Lightweight better-sqlite3-compatible adapter backed by Node.js / Electron's
 * built-in native `node:sqlite` (DatabaseSync).
 *
 * Benefits:
 * - Zero native C++ addon compilation / cross-compilation issues
 * - Full native SQLite 3.x `.db` file compatibility (WAL, VACUUM, FK, transactions)
 * - Identical behavior on Windows x64, macOS arm64, and Linux
 */
export function openSqliteDatabase(dbPath) {
  const raw = new DatabaseSync(dbPath);
  let txDepth = 0;

  const normalizeArgs = (args) =>
    args.map((v) => {
      if (v === undefined) return null;
      if (typeof v === 'boolean') return v ? 1 : 0;
      return v;
    });

  const wrapStatement = (sql) => {
    const stmt = raw.prepare(sql);
    return {
      run(...args) {
        const res = stmt.run(...normalizeArgs(args));
        return {
          changes: Number(res?.changes ?? 0),
          lastInsertRowid: res?.lastInsertRowid ?? 0,
        };
      },
      get(...args) {
        return stmt.get(...normalizeArgs(args));
      },
      all(...args) {
        return stmt.all(...normalizeArgs(args));
      },
    };
  };

  return {
    exec(sql) {
      raw.exec(sql);
      return this;
    },
    pragma(expr) {
      const sql = `PRAGMA ${expr}`;
      if (expr.includes('=')) {
        raw.exec(sql);
        return undefined;
      }
      return raw.prepare(sql).all();
    },
    prepare(sql) {
      return wrapStatement(sql);
    },
    transaction(fn) {
      return (...args) => {
        const isNested = txDepth > 0;
        const spName = `sp_${txDepth}`;
        raw.exec(isNested ? `SAVEPOINT ${spName}` : 'BEGIN');
        txDepth += 1;
        try {
          const result = fn(...args);
          txDepth -= 1;
          raw.exec(isNested ? `RELEASE SAVEPOINT ${spName}` : 'COMMIT');
          return result;
        } catch (err) {
          txDepth -= 1;
          try {
            raw.exec(
              isNested
                ? `ROLLBACK TO SAVEPOINT ${spName}; RELEASE SAVEPOINT ${spName}`
                : 'ROLLBACK'
            );
          } catch {
            // ignore rollback errors
          }
          throw err;
        }
      };
    },
    close() {
      raw.close();
    },
  };
}
