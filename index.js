const core = require('@actions/core');
const exec = require('@actions/exec');

async function run() {
    try {
        let imageVersion = core.getInput('docker-version');
        const location = core.getInput('location') || '';
        const instance = core.getInput('instance');
        const artifact = core.getInput('artifact');
        const pdf = core.getInput('pdf');
        const workspace = process.env.GITHUB_WORKSPACE;
        const container = core.getInput('container') || '';
        const workingDirectory = core.getInput('workingDirectory') || '/github/workspace';
        const isGroup = core.getInput('is-group') || 'false';

        // Set a default docker image if docker-version is undefined
        if (!imageVersion) {
            imageVersion = '232.10275';
        }

        const builderArgs = [
            '-source-dir', `${workingDirectory}/${location}`,
            isGroup !== 'false' ? '-g' : '-product', instance,
        ];
        if (pdf) {
            builderArgs.push('-pdf', pdf);
        }

        const commands = `
            workingDirectory="$1"
            artifact="$2"
            shift 2
            export DISPLAY=:99
            Xvfb :99 &
            git config --global --add safe.directory "$workingDirectory"
            /opt/builder/bin/idea.sh helpbuilderinspect "$@" --runner github -output-dir "$workingDirectory/artifacts/" || true
            echo "Test existing artifacts"
            test -e "$workingDirectory/artifacts/$artifact" && echo "$artifact" exists
            if [ -z "$(ls -A "$workingDirectory/artifacts/" 2>/dev/null)" ]; then
               echo "Artifacts not found" && false
            else
               chmod 777 "$workingDirectory/artifacts/"
               ls -la "$workingDirectory/artifacts/"
            fi
        `;

        const args = [
            'run',
            '--rm',
        ]
        if (container !== '') {
            args.push("--volumes-from", container);
        } else {
            args.push("-v", `${workspace}:${workingDirectory}`);
        }
        args.push(
            `registry.jetbrains.team/p/writerside/builder/writerside-builder:${imageVersion}`,
            '/bin/bash',
            '-c',
            commands,
            'writerside', // bash -c takes the first argument as $0
            workingDirectory,
            artifact,
            ...builderArgs
        )
        // Run your Docker container
        await exec.exec('docker', args);
    }
    catch (error) {
        core.setFailed(error.message);
    }
}

run();