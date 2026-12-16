const providers = {
    intrepid: 'Intrepid Travel',
    'g-adventures': 'G Adventures',
    exodus: 'Exodus Adventure Travels'
};
const operations = [
    {
        id: 'group-tours',
        name: 'الكروبات السياحية',
        schema: 'search',
        contract: { mode: 'stream' }
    },
    {
        id: 'group-tour-details',
        name: 'تفاصيل الرحلة',
        schema: 'details',
        parentId: 'group-tours',
        contract: { mode: 'direct', requireOfferId: true }
    }
];

async function setup() {
    const [endpoint, projectId] = process.argv.slice(2);
    const url = URL.parse(endpoint ?? '');
    const loopback = ['localhost', '127.0.0.1', '[::1]'];
    if (!url || (url.protocol !== 'https:' && !(url.protocol === 'http:' && loopback.includes(url.hostname)))
        || url.username || url.password || url.search || url.hash || !['/v1', '/v1/'].includes(url.pathname)
        || !projectId || projectId === 'console') {
        throw new Error('Provide the Appwrite HTTPS /v1 URL (or a local HTTP URL) and a project ID.');
    }

    const cookie = (await Bun.stdin.text()).trim();
    if (!cookie) {
        throw new Error('An Appwrite Console administrator session cookie is required.');
    }

    async function request(path, { method = 'GET', body, allowMissing = false } = {}) {
        const headers = {
            Origin: url.origin,
            Cookie: cookie,
            'X-Appwrite-Project': projectId,
            'X-Appwrite-Mode': 'admin'
        };
        if (body && !(body instanceof FormData)) {
            headers['Content-Type'] = 'application/json';
            body = JSON.stringify(body);
        }

        let response;
        try {
            response = await fetch(`${url.origin}/v1/${path}`, {
                method,
                headers,
                body,
                redirect: 'error',
                signal: AbortSignal.timeout(30_000)
            });
        } catch {
            throw new Error(`${method} ${path}: connection failed or timed out.`);
        }
        if (allowMissing && response.status === 404) {
            return null;
        }
        if (!response.ok) {
            const failure = await response.json().catch(() => ({}));
            const type = /^[a-z0-9_]+$/.test(failure.type ?? '') ? ` (${failure.type})` : '';
            throw new Error(`${method} ${path}: HTTP ${response.status}${type}.`);
        }
        return response.json();
    }

    const { endpoints } = await request('external-services');
    for (const operation of operations) {
        const existing = endpoints.find(({ id }) => id === operation.id);
        if (existing && (existing.parentId ?? '') !== (operation.parentId ?? '')) {
            throw new Error(`Endpoint ${operation.id} belongs to a different section.`);
        }
    }

    const deployments = new Map();
    for (const [provider, label] of Object.entries(providers)) {
        const functionId = `group-tours-${provider}`;
        const path = `functions/${functionId}`;
        const name = `Group tours · ${label}`;
        const existing = await request(path, { allowMissing: true });
        if (existing && (existing.name !== name || existing.runtime !== 'node-22')) {
            throw new Error(`Function ID ${functionId} is already in use.`);
        }
        if (!existing) {
            await request('functions', {
                method: 'POST',
                body: { functionId, name, runtime: 'node-22', entrypoint: 'index.js', execute: ['users'], timeout: 18 }
            });
        }
        const { variables } = await request(`${path}/variables`);
        const binding = variables.find(({ key }) => key === 'GROUP_TOUR_PROVIDER');
        if (!binding) {
            if (existing?.deploymentId) {
                throw new Error(`Active Function ${functionId} has no provider binding.`);
            }
            await request(`${path}/variables`, {
                method: 'POST',
                body: {
                    variableId: functionId,
                    key: 'GROUP_TOUR_PROVIDER',
                    value: provider,
                    secret: false
                }
            });
        } else if (binding.value !== provider) {
            throw new Error(`Function ${functionId} has a different provider binding.`);
        }

        if (existing?.deploymentId) {
            if (!existing.enabled) {
                throw new Error(`Enable Function ${functionId} before running setup.`);
            }
            console.log(`Using active Function ${functionId}`);
            continue;
        }

        const prior = await request(`${path}/deployments`);
        let deployment = prior.deployments.find(({ status }) => ['waiting', 'processing', 'building'].includes(status));
        if (!deployment) {
            const form = new FormData();
            form.set('entrypoint', 'index.js');
            form.set('activate', 'true');
            form.set('code', Bun.file(new URL('group-tours.tar.gz', import.meta.url)), 'group-tours.tar.gz');
            deployment = await request(`${path}/deployments`, { method: 'POST', body: form });
        }
        deployments.set(functionId, deployment.$id);
    }

    const deadline = Date.now() + 240_000;
    while (deployments.size && Date.now() < deadline) {
        await Promise.all([...deployments].map(async ([functionId, deploymentId]) => {
            const path = `functions/${functionId}`;
            const deployment = await request(`${path}/deployments/${deploymentId}`);
            if (['failed', 'canceled'].includes(deployment.status)) {
                throw new Error(`Deployment failed for ${functionId}. Check its build log in the Console.`);
            }
            if (deployment.status === 'ready' && (await request(path)).deploymentId === deploymentId) {
                deployments.delete(functionId);
                console.log(`Activated Function ${functionId}`);
            }
        }));
        if (deployments.size) {
            await Bun.sleep(2000);
        }
    }
    if (deployments.size) {
        throw new Error('Function builds did not activate in time. Check the Console and rerun setup.');
    }

    for (const operation of operations) {
        if (endpoints.some(({ id }) => id === operation.id)) {
            console.log(`Kept existing endpoint ${operation.id}`);
            continue;
        }
        const providerOptions = Object.fromEntries(Object.keys(providers).map((id) => [
            `group-tours-${id}`, { id, priority: 0, timeoutSeconds: 17, settings: { operation: operation.schema } }
        ]));
        const profile = { providers: Object.keys(providerOptions), providerOptions, filter: '' };
        const inputSchema = await Bun.file(new URL(`${operation.schema}-input.json`, import.meta.url)).json();
        const resultSchema = await Bun.file(new URL(`${operation.schema}-result.json`, import.meta.url)).json();
        await request(`external-services/${operation.id}`, {
            method: 'PUT',
            body: {
                name: operation.name,
                parentId: operation.parentId,
                createOnly: true,
                configuration: { contract: operation.contract, inputSchema, resultSchema, test: profile, production: profile }
            }
        });
        console.log(`Created endpoint ${operation.id}`);
    }
}

try {
    await setup();
} catch (error) {
    console.error(error.message);
    process.exitCode = 1;
}
