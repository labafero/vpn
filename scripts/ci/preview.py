"""Deploy remoto da árvore Git aprovada pela CI, sem executar scripts da PR no runner."""
import json
import os
import re
import tarfile
import tempfile
from io import BytesIO
from pathlib import Path
from urllib.error import HTTPError
from urllib.request import Request, urlopen

from delivery import REF, SENTRY, SITE, TEAM, command, current, github, require


def api(path, method='GET', body=None, missing=False):
    token = os.getenv('VERCEL_TOKEN')
    require(token, 'Configurar VERCEL_TOKEN em pr-preview')
    req = Request(f'https://api.vercel.com/{path}?teamId={TEAM}', method=method,
                  headers={'Authorization': 'Bearer ' + token, 'Content-Type': 'application/json'},
                  data=json.dumps(body).encode() if body else None)
    try:
        with urlopen(req, timeout=30) as response:
            return json.loads(response.read() or b'{}')
    except HTTPError as e:
        if missing and e.code == 404:
            return None
        raise


def alias(number):
    return f'vpn-pr-{int(number)}.labafero.com'


def owned(record, number):
    require(record['projectId'] == SITE and record['alias'] == alias(number),
            'Alias pertence a outro destino')
    deployment = api('v13/deployments/' + record['deploymentId'])
    require(deployment['projectId'] == SITE and deployment['target'] in (None, 'preview')
            and not deployment.get('customEnvironment')
            and deployment['meta'].get('vpnPr') == str(number), 'Alias fora desta PR')


def close(number):
    record = api('v4/aliases/' + alias(number), missing=True)
    if record:
        owned(record, number)
        require(github(f'pulls/{number}')['state'] == 'closed', 'PR reaberta')
        api('v2/aliases/' + record['uid'], 'DELETE')


def publish(project, number, sha, variables):
    with tempfile.TemporaryDirectory() as tmp:
        archive = command('git', 'archive', '--format=tar', sha)
        with tarfile.open(fileobj=BytesIO(archive)) as tar:
            require(all((f.isfile() or f.isdir()) and '.vercel' not in Path(f.name).parts
                        for f in tar), 'Arquivo não permitido no deploy')
            tar.extractall(tmp, filter='data')
        args = ['vercel', 'deploy', '--yes', '--environment', 'preview', '--scope', TEAM,
                '--token', os.environ['VERCEL_TOKEN'], '--meta', f'githubCommitSha={sha}',
                '--meta', f'vpnPr={number}']
        for key, value in variables.items():
            args.extend(['--env', f'{key}={value}', '--build-env', f'{key}={value}'])
        env = {k: os.environ[k] for k in ('PATH', 'HOME')}
        env.update(VERCEL_ORG_ID=TEAM, VERCEL_PROJECT_ID=project, CI='1')
        url = command(*args, cwd=tmp, env=env).decode().strip()
    require(re.fullmatch(r'https://[a-z0-9-]+\.vercel\.app', url), 'URL Vercel inesperada')
    data = api('v13/deployments/' + url[8:])
    require(data['projectId'] == project and data['readyState'] == 'READY'
            and data['target'] in (None, 'preview') and not data.get('customEnvironment')
            and data['meta']['githubCommitSha'] == sha and data['meta']['vpnPr'] == str(number),
            'Projeto, versão ou destino divergente')
    print(project, data['id'], sha)
    return data


def deploy(run, number):
    domain = alias(number)
    origin = 'https://' + domain
    sha = run['head_sha']
    require(os.environ['SUPABASE_URL'].rstrip('/') == f'https://{REF}.supabase.co'
            and os.environ['SUPABASE_KEY'], 'Variáveis públicas de VPN_RP ausentes ou divergentes')
    for project in (SITE, SENTRY):
        settings = api('v9/projects/' + project)
        require(settings.get('ssoProtection') and settings['link']['productionBranch'] == 'main',
                'Verificar proteção e branch de produção na Vercel')
    variables = {
        'NUXT_PUBLIC_SUPABASE_URL': os.environ['SUPABASE_URL'],
        'NUXT_PUBLIC_SUPABASE_KEY': os.environ['SUPABASE_KEY'],
        'NUXT_PUBLIC_VPN_MONITOR_URL': origin,
        'NUXT_MONITOR_ORIGIN': origin,
    }
    sentry = publish(SENTRY, number, sha, variables)
    variables.update(NUXT_PUBLIC_VPN_SITE_URL=origin, NUXT_PUBLIC_VPN_AUTH_URL=origin,
                     NUXT_PUBLIC_VPN_NEWS_URL=origin,
                     NUXT_SENTRY_URL='https://' + sentry['url'] + '/api/v1')
    require(current(run) == number, 'PR mudou')
    site = publish(SITE, number, sha, variables)
    record = api('v4/aliases/' + domain, missing=True)
    if record:
        owned(record, number)
    require(current(run) == number, 'PR mudou')
    api('v2/deployments/' + site['id'] + '/aliases', 'POST', {'alias': domain})
    require(api('v4/aliases/' + domain)['deploymentId'] == site['id'], 'Alias divergente')
    print(origin)
