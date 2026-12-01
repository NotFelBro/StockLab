"""Verificação reproduzível do limite diário do agendador de backups."""

import os
import time
import unittest
from contextlib import closing
from pathlib import Path
from tempfile import TemporaryDirectory
from threading import Event
from unittest.mock import patch

from server import BACKUP_SECONDS, backup_loop, database, initialize, stock_payload


class DailyBackup(unittest.TestCase):
    def test_agendador_respeita_a_janela_de_24_horas(self):
        self.assertEqual(BACKUP_SECONDS, 24 * 60 * 60)
        with TemporaryDirectory(prefix='stocklab-backup-diario-') as folder:
            directory = Path(folder)
            path = directory / 'estoque.sqlite3'
            with closing(database(path)) as conn, conn:
                initialize(conn)
                conn.execute('INSERT INTO stock VALUES (1, 1, ?)',
                             (stock_payload({'products': [], 'movements': [], 'inventories': []}),))

            def run_tick(at):
                stop = Event()
                with patch('server.time.time', return_value=at), patch.object(
                    stop, 'wait', side_effect=lambda timeout: stop.set()
                ) as wait:
                    backup_loop(path, directory, stop)
                    wait.assert_called_once_with(60)

            def internal_dates():
                with closing(database(path)) as conn:
                    return [row['created'] for row in conn.execute(
                        'SELECT created FROM backups ORDER BY created'
                    )]

            first_tick = int(time.time())
            run_tick(first_tick)
            first, = directory.glob('stocklab-auto-*.json')
            os.utime(first, (first_tick, first_tick))
            self.assertEqual(internal_dates(), [first_tick])

            run_tick(first_tick + BACKUP_SECONDS - 1)
            self.assertEqual(list(directory.glob('stocklab-auto-*.json')), [first])
            self.assertEqual(internal_dates(), [first_tick])

            threshold = first_tick + BACKUP_SECONDS
            run_tick(threshold)
            self.assertEqual(sorted(file.name for file in directory.glob('stocklab-auto-*.json')),
                             sorted([first.name, f'stocklab-auto-{threshold}.json']))
            self.assertEqual(internal_dates(), [first_tick, threshold])
