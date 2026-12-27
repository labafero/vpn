"""Publicar no commit da PR o resultado da entrega executada pela main."""
import os
import re
import subprocess
import sys


def result(plan, migrations, migrate):
    if plan == 'success':
        if migrations == 'false' and migrate == 'skipped':
            return 'success', 'Sem migrations novas'
        if migrations == 'true' and migrate == 'success':
            return 'success', 'Histórico de VPN_RP conferido'
    return 'failure', 'Entrega sem confirmação das migrations'


def main(mode):
    sha = os.environ['HEAD_SHA']
    if not re.fullmatch('[a-f0-9]{40}', sha):
        raise SystemExit('SHA inválido')
    if mode == 'pending':
        state, description = 'pending', 'Aguardando verificação das migrations'
    elif mode == 'report':
        state, description = result(os.environ['PLAN'], os.environ['MIGRATIONS'], os.environ['MIGRATE'])
    else:
        raise SystemExit('Operação inválida')
    repo = os.environ['GITHUB_REPOSITORY']
    url = f"https://github.com/{repo}/actions/runs/{os.environ['GITHUB_RUN_ID']}"
    subprocess.run([
        'gh', 'api', '--silent', '-X', 'POST', f'repos/{repo}/statuses/{sha}',
        '-f', 'context=vpn/migrations', '-f', f'state={state}',
        '-f', f'description={description}', '-f', f'target_url={url}'
    ], check=True)


if __name__ == '__main__':
    main(sys.argv[1])
