import json
import unittest
from contextlib import closing
from pathlib import Path
from tempfile import TemporaryDirectory

from server import (
    ApiError, Handler, current, database, initialize, make_backup, rollback_stock, token_digest,
)


class StockMigrationTest(unittest.TestCase):
    def test_migration_restore_and_rollback_preserve_legacy_stock(self):
        data = {
            'products': [
                {'id': 8, 'name': 'Caixa', 'sku': 'CX', 'category': 'Embalagens',
                 'price': 5.0, 'stock': 12, 'active': False},
            ],
            'movements': [
                {'id': 17, 'productId': 8, 'product': 'Caixa', 'type': 'entrada',
                 'quantity': 12, 'date': '2026-11-30', 'note': ''},
                {'id': 4, 'productId': 99, 'product': 'Antigo', 'type': 'saida',
                 'quantity': 1, 'date': '2026-11-30'},
            ],
            'inventories': [
                {'productId': 8, 'product': 'Caixa', 'previous': 11, 'counted': 12,
                 'reason': 'Contagem', 'date': '2026-11-30', 'responsible': 'Gestor'},
            ],
            'legacyField': {'version': 1},
        }
        raw = json.dumps(data)
        with TemporaryDirectory() as folder, closing(database(Path(folder) / 'legacy.db')) as conn:
            conn.executescript("""
                CREATE TABLE stock (id INTEGER PRIMARY KEY, revision INTEGER NOT NULL, payload TEXT NOT NULL);
                CREATE TABLE backups (
                    id INTEGER PRIMARY KEY, created INTEGER NOT NULL, payload TEXT NOT NULL, checksum TEXT NOT NULL
                );
            """)
            with conn:
                conn.execute('INSERT INTO stock VALUES (1, 29, ?)', (raw,))
                conn.execute('INSERT INTO backups VALUES (3, 42, ?, ?)', (raw, token_digest(raw)))
            initialize(conn)
            initialize(conn)
            self.assertEqual(current(conn), {'revision': 29, 'data': data})
            self.assertEqual(conn.execute('SELECT COUNT(*) FROM stock').fetchone()[0], 0)
            self.assertEqual(conn.execute('SELECT productId FROM stock_movements ORDER BY position').fetchall()[0][0], 8)
            self.assertEqual(conn.execute('PRAGMA foreign_key_check').fetchall(), [])
            old_backup = Handler.read_backup(conn, 3)
            self.assertEqual(old_backup['archive']['payload'], raw)
            restored = Handler.restore_backup(conn, old_backup, 29, 'Gestor')
            self.assertEqual(restored, {'revision': 30, 'data': data})
            with conn:
                backup_id = make_backup(conn)
            self.assertEqual(Handler.read_backup(conn, backup_id)['data'], data)
            rollback_stock(conn)
            rollback_stock(conn)
            legacy = conn.execute('SELECT revision, payload FROM stock').fetchone()
            self.assertEqual(legacy['revision'], 30)
            self.assertEqual(json.loads(legacy['payload']), data)
            self.assertEqual(conn.execute('SELECT COUNT(*) FROM audit_events').fetchone()[0], 1)
            initialize(conn)
            self.assertEqual(current(conn), restored)

    def test_failed_migration_keeps_legacy_payload(self):
        with TemporaryDirectory() as folder, closing(database(Path(folder) / 'legacy.db')) as conn:
            conn.execute('CREATE TABLE stock (id INTEGER PRIMARY KEY, revision INTEGER, payload TEXT)')
            with conn:
                conn.execute("INSERT INTO stock VALUES (1, 3, '{}')")
            with self.assertRaises(ApiError):
                initialize(conn)
            row = conn.execute('SELECT revision, payload FROM stock').fetchone()
            self.assertEqual(tuple(row), (3, '{}'))
