"""Valida a conexão de migrations da main sem executar SQL de entrega."""
import os
import tempfile
from pathlib import Path

from delivery import DIR, check_url, command, pending, require, tree


def validate():
    uri = os.getenv('SUPABASE_DB_URL', '')
    check_url(uri)
    files = tree('HEAD')
    require(files, 'Nenhuma migration local encontrada')
    expected = [Path(name).name[:14] for name in sorted(files)]
    with tempfile.TemporaryDirectory() as tmp:
        (Path(tmp) / DIR).mkdir(parents=True)
        for path, oid in files.items():
            (Path(tmp) / path).write_bytes(command('git', 'cat-file', 'blob', oid))

        def cli(*args):
            return command('supabase', *args, '--db-url', uri, '--agent', 'no',
                           '--output-format', 'text', cwd=tmp).decode()

        before = pending(cli('migration', 'list'), expected)
        print(f'VPN_RP conectado. {len(expected)} versões locais, {len(before)} pendentes.')
        cli('db', 'push', '--dry-run', '--skip-vault')
        after = pending(cli('migration', 'list'), expected)
        require(before == after, 'O histórico mudou durante a simulação')
        print('Dry run concluído. Histórico remoto de versões inalterado.')


if __name__ == '__main__':
    validate()
