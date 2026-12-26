"""Executado somente da main. Tratar a árvore da PR como dados."""
import json
import os
import re
import subprocess
import sys
import tempfile
from pathlib import Path
from urllib.parse import unquote, urlsplit

REPO = 'labafero/vpn'
REF = 'zxzigoaddoslkokbzmyc'
DIR = 'supabase/migrations'


def require(ok, message):
    if not ok:
        raise SystemExit(message)


def command(*args, **kwargs):
    result = subprocess.run(args, capture_output=True, **kwargs)
    require(result.returncode == 0, f'Falha em {args[0]} {args[1]} (saída privada omitida)')
    return result.stdout


def github(path, *args):
    return json.loads(command('gh', 'api', f'repos/{REPO}/{path}', *args))


def current(run, *, planning=False):
    # workflow_run.pull_requests pode estar vazio.
    state = 'all' if planning else 'open'
    prs = github('pulls', '-X', 'GET', '-f', f'state={state}', '-f', 'base=main',
                 '-f', 'head=labafero:' + run['head_branch'])
    matches = [p for p in prs if p['head']['sha'] == run['head_sha']
               and p['head']['repo']['full_name'] == REPO and p['user']['id'] == 89232048]
    if run['pull_requests']:
        numbers = {p['number'] for p in run['pull_requests']}
        matches = [p for p in matches if p['number'] in numbers]
    if planning and matches and all(p['merged_at'] for p in matches):
        return None
    matches = [p for p in matches if p['state'] == 'open']
    require(len(matches) == 1, 'PR ausente, desatualizada ou de autor não autorizado')
    pr = matches[0]
    require(pr['base']['sha'] == os.environ['GITHUB_SHA'], 'main mudou. Revalidar a PR na CI.')
    return pr['number']


def tree(sha):
    files = {}
    for row in command('git', 'ls-tree', '-rz', sha, '--', DIR).split(b'\0'):
        if not row:
            continue
        meta, path = row.decode().split('\t', 1)
        mode, kind, oid = meta.split()
        require(mode in ('100644', '100755') and kind == 'blob'
                and re.fullmatch(DIR + r'/[0-9]{14}_[a-zA-Z0-9_-]+\.sql', path),
                'Arquivo de migration inválido')
        files[path] = oid
    return files


def additions(base, head):
    versions = [Path(f).name[:14] for f in head]
    require(len(set(versions)) == len(head), 'Versões SQL duplicadas')
    require(base.items() <= head.items(), 'Migration publicada alterada ou removida')
    new = sorted(head.keys() - base.keys())
    require(not new or Path(new[0]).name[:14] > Path(max(base, default='')).name[:14],
            'Migration fora de ordem')
    return new


def check_url(uri):
    u = urlsplit(uri)
    direct = u.hostname == f'db.{REF}.supabase.co'
    pool = (u.hostname == 'aws-1-us-east-2.pooler.supabase.com'
            and unquote(u.username or '').endswith('.' + REF))
    require(u.scheme in ('postgres', 'postgresql') and (direct or pool)
            and u.port in (None, 5432) and u.path == '/postgres' and u.password
            and not u.fragment and u.query in ('', 'sslmode=require', 'sslmode=verify-full'),
            'SUPABASE_DB_URL ausente ou destino diferente de VPN_RP')


def pending(table, expected):
    rows = [line.replace('`', '').split('|') for line in table.splitlines()
            if '|' in line and re.search(r'\d{14}', line)]
    local = [r[0].strip() for r in rows]
    remote = [r[1].strip() for r in rows if r[1].strip()]
    require(local == expected and remote == expected[:len(remote)],
            'Histórico remoto divergente ou ilegível')
    return expected[len(remote):]


def migrate(run, files, new):
    uri = os.getenv('SUPABASE_DB_URL', '')
    check_url(uri)
    versions = [Path(f).name[:14] for f in sorted(files)]
    with tempfile.TemporaryDirectory() as tmp:
        (Path(tmp) / DIR).mkdir(parents=True)
        for path, oid in files.items():
            (Path(tmp) / path).write_bytes(command('git', 'cat-file', 'blob', oid))

        def cli(*args):
            return command('supabase', *args, '--db-url', uri, '--agent', 'no',
                           '--output-format', 'text', cwd=tmp).decode()

        todo = pending(cli('migration', 'list'), versions)
        require(set(todo) <= {Path(p).name[:14] for p in new}, 'Pendências fora desta PR')
        if todo:
            print('Versões autorizadas:', *todo)
            cli('db', 'push', '--skip-vault', '--dry-run')
            current(run)
            cli('db', 'push', '--skip-vault', '--yes')
        require(not pending(cli('migration', 'list'), versions), 'Há migrations pendentes')
        print('Histórico de VPN_RP conferido.')


def main():
    event = json.loads(Path(os.environ['GITHUB_EVENT_PATH']).read_text())
    mode = sys.argv[1]
    require(mode in ('plan', 'migrate'), 'Operação inválida')
    run = event['workflow_run']
    number = current(run, planning=mode == 'plan')
    if number is None:
        with open(os.environ['GITHUB_STEP_SUMMARY'], 'a') as out:
            print(f"PR já integrada antes do fim da CI de {run['head_sha']}. Planejamento dispensado. Nenhum SQL executado.", file=out)
        return
    sha = run['head_sha']
    require(re.fullmatch('[a-f0-9]{40}', sha), 'SHA inválido')
    base = tree(os.environ['GITHUB_SHA'])
    files = tree(sha)
    new = additions(base, files)
    if mode == 'plan':
        with open(os.environ['GITHUB_OUTPUT'], 'a') as out:
            print(f'number={number}\nmigrations={str(bool(new)).lower()}', file=out)
        with open(os.environ['GITHUB_STEP_SUMMARY'], 'a') as out:
            print(f'PR #{number} · {sha} · VPN_RP', file=out)
            for path in new:
                print(f'\n- [{path}](https://github.com/{REPO}/blob/{sha}/{path})', file=out)
    elif mode == 'migrate':
        require(new, 'Sem migrations novas')
        migrate(run, files, new)


if __name__ == '__main__':
    main()
