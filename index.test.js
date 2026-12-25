const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const { readFileSync } = require('node:fs');
const { test } = require('node:test');
const vm = require('node:vm');

const source = readFileSync(require.resolve('./index.js'), 'utf8');

function dockerArgs(inputs) {
    let args;
    const modules = {
        '@actions/core': {
            getInput: name => inputs[name] || '',
            setFailed: assert.fail,
        },
        '@actions/exec': {
            exec(command, values) {
                assert.equal(command, 'docker');
                args = Array.from(values);
            },
        },
    };
    vm.runInNewContext(source, {
        require: name => modules[name],
        process: { env: { GITHUB_WORKSPACE: '/host workspace' } },
    });
    return args;
}

for (const [flag, inputs] of [
    ['-product', { instance: 'Savvy Position Label/pl' }],
    ['-g', {
        'is-group': 'true',
        instance: 'Team\'s "$HOME" $(printf expanded) *; docs/group',
        container: 'existing',
    }],
    ['-product', {
        'is-group': 'false',
        instance: 'Team\'s "$HOME" $(printf expanded) *; docs/pl',
        workingDirectory: '/docs workspace',
        location: 'source $HOME',
        pdf: 'PDF options.xml',
        artifact: 'my archive.zip',
        'docker-version': 'custom',
    }],
]) {
    test(`${flag} preserves literal builder arguments for ${inputs.instance}`, () => {
        const dir = inputs.workingDirectory || '/github/workspace';
        const [run, remove, mount, volume, image, shell, option, script, ...params] = dockerArgs(inputs);
        assert.deepEqual([run, remove, mount, volume, image, shell, option], [
            'run', '--rm',
            inputs.container ? '--volumes-from' : '-v',
            inputs.container || `/host workspace:${dir}`,
            `registry.jetbrains.team/p/writerside/builder/writerside-builder:${inputs['docker-version'] || '232.10275'}`,
            '/bin/bash', '-c',
        ]);

        // Run the actual shell script with container commands stubbed out.
        const stubs = `
            Xvfb() { :; }
            git() { :; }
            capture_builder() { printf '%s\\0' "$@"; exit 0; }
        `;
        const command = script.replace('/opt/builder/bin/idea.sh', 'capture_builder');
        assert.notEqual(command, script);
        const output = execFileSync(shell, [option, stubs + command, ...params], { encoding: 'utf8' });
        assert.deepEqual(output.split('\0'), [
            'helpbuilderinspect', '-source-dir', `${dir}/${inputs.location || ''}`,
            flag, inputs.instance,
            ...(inputs.pdf ? ['-pdf', inputs.pdf] : []),
            '--runner', 'github', '-output-dir', `${dir}/artifacts/`, '',
        ]);
    });
}
