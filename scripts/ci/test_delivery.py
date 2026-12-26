import os
import unittest
from unittest.mock import patch

import delivery as d
import dry_run
import preview

A = '20261214000300'
B = '20261214000400'
OLD = f'{d.DIR}/{A}_old.sql'
NEW = f'{d.DIR}/{B}_new.sql'


class DeliveryTest(unittest.TestCase):
    @patch.dict(os.environ, SUPABASE_DB_URL=f'postgres://postgres:test@db.{d.REF}.supabase.co/postgres')
    @patch('dry_run.tree', return_value={OLD: 'a', NEW: 'b'})
    @patch('dry_run.command')
    def test_dry_run_never_applies(self, command, tree):
        before = f'{A} | {A} |\n{B} | |'.encode()
        after = f'{A} | {A} |\n{B} | {B} |'.encode()
        for result in (before, after):
            command.reset_mock()
            command.side_effect = [b'', b'', before, b'', result]
            if result == before:
                dry_run.validate()
            else:
                with self.assertRaisesRegex(SystemExit, 'histórico mudou'):
                    dry_run.validate()
            calls = [c.args for c in command.call_args_list if c.args[0] == 'supabase']
            self.assertEqual([args[1:3] for args in calls],
                             [('migration', 'list'), ('db', 'push'), ('migration', 'list')])
            self.assertIn('--dry-run', calls[1])
            self.assertIn('--skip-vault', calls[1])
            self.assertNotIn('--yes', calls[1])

    def test_only_append(self):
        base = {OLD: 'one'}
        self.assertEqual(d.additions(base, base), [])
        self.assertEqual(d.additions(base, {**base, NEW: 'two'}), [NEW])
        for invalid in [{}, {OLD: 'edit'}, {**base, NEW.replace(B, A): 'two'},
                        {**base, NEW.replace(B, '20000101000000'): 'early'}]:
            with self.assertRaises(SystemExit):
                d.additions(base, invalid)

    def test_history(self):
        table = f'Local | Remote | Time\n`{A}` | `{A}` | time\n`{B}` | |'
        self.assertEqual(d.pending(table, [A, B]), [B])
        self.assertEqual(d.pending(f'{A} | {A} |', [A]), [])
        for wrong in ['', f'{A} | {B} |', f' | {B} |']:
            with self.assertRaises(SystemExit):
                d.pending(wrong, [A])

    def test_target(self):
        url = f'postgresql://postgres.{d.REF}:example@aws-1-us-east-2.pooler.supabase.com:5432/postgres'
        d.check_url(url)
        for wrong in [url.replace(d.REF, 'another'), url.replace('5432', '6543'),
                      url + '?host=other', '', url.replace('.com:', '.com.invalid:')]:
            with self.assertRaises(SystemExit):
                d.check_url(wrong)

    @patch.dict(os.environ, GITHUB_SHA='main-sha')
    @patch('delivery.github')
    def test_current(self, github):
        run = dict(head_branch='topic', head_sha='tested', pull_requests=[])
        pr = dict(head=dict(sha='tested', repo=dict(full_name=d.REPO)),
                  base=dict(sha='main-sha'), user=dict(id=89232048), number=42)
        github.return_value = [pr]
        self.assertEqual(d.current(run), 42)
        for bad in [[], [dict(pr, base=dict(sha='advanced'))],
                    [dict(pr, head=dict(sha='updated'))], [dict(pr, user=dict(id=0))]]:
            github.return_value = bad
            with self.assertRaises(SystemExit):
                d.current(run)

    @patch('delivery.current', side_effect=SystemExit('stale'))
    @patch('delivery.command')
    @patch.dict(os.environ, SUPABASE_DB_URL=f'postgres://postgres:test@db.{d.REF}.supabase.co/postgres')
    def test_stale_after_dry_run(self, command, current):
        command.side_effect = [b'', b'', f'{A} | {A} |\n{B} | |'.encode(), b'']
        with self.assertRaisesRegex(SystemExit, 'stale'):
            d.migrate({}, {OLD: 'a', NEW: 'b'}, [NEW])
        self.assertIn('--dry-run', command.call_args.args)
        self.assertFalse(any('--yes' in call.args for call in command.call_args_list))

    @patch('delivery.current', return_value=42)
    @patch('delivery.command')
    @patch.dict(os.environ, SUPABASE_DB_URL=f'postgres://postgres:test@db.{d.REF}.supabase.co/postgres')
    def test_approved_migration(self, command, current):
        before = f'{A} | {A} |\n{B} | |'.encode()
        after = f'{A} | {A} |\n{B} | {B} |'.encode()
        command.side_effect = [b'', b'', before, b'', b'', after]
        d.migrate({}, {OLD: 'a', NEW: 'b'}, [NEW])
        calls = [c.args for c in command.call_args_list]
        self.assertIn('--dry-run', calls[3])
        self.assertIn('--yes', calls[4])
        self.assertEqual(calls[5][:3], ('supabase', 'migration', 'list'))

    @patch('preview.github', return_value={'state': 'open'})
    @patch('preview.api')
    def test_reopened_pr_keeps_alias(self, api, github):
        api.side_effect = [
            dict(projectId=d.SITE, alias=preview.alias(42), deploymentId='d', uid='alias'),
            dict(projectId=d.SITE, target=None, meta=dict(vpnPr='42'))
        ]
        with self.assertRaisesRegex(SystemExit, 'reaberta'):
            preview.close(42)
        self.assertEqual(api.call_count, 2)

    @patch('preview.api')
    def test_alias(self, api):
        record = dict(projectId=d.SITE, alias=preview.alias(42), deploymentId='deploy')
        api.return_value = dict(projectId=d.SITE, target=None, meta=dict(vpnPr='42'))
        preview.owned(record, 42)
        api.return_value['target'] = 'production'
        with self.assertRaises(SystemExit):
            preview.owned(record, 42)


if __name__ == '__main__':
    unittest.main()
