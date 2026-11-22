# Generator

The tools that made the vectors in `core/tx-hashing/vectors/` of the wallet repository, and the Daml package of their scenarios in `daml/`. They run the package's source from `../../wallet/core/tx-hashing/src` and write only into `../../wallet/core/tx-hashing/vectors/`, or into the folder that `VECTORS_DIR` names for `generate-vectors.ts`, with the wallet cloned next to this repository as in [Running the checks](../README.md#running-the-checks).

## Mutation and reject vectors

`mutate-vectors.ts` makes `mutation/` and `reject/` from `v2/`, `v3/` and `v4/`, without a participant. The `mutation` job of CI runs the same commands:

```sh
# in ../../wallet, with pnpm 12.15.0
pnpm install --frozen-lockfile --ignore-scripts \
    --filter wallet-kernel --filter @canton-network/core-ledger-proto
# in this folder
../../wallet/node_modules/.bin/tsx mutate-vectors.ts
git -C ../../wallet status --short core/tx-hashing/vectors
```

The run ends with `mutation: 22 written, reject: 49 written`. From the committed `v2/`, `v3/` and `v4/` it writes the committed files again, so `git status` prints nothing.

A run writes nothing if a mutation vector is refused or keeps the hash of its accepted vector, or if a reject vector is hashed or refused with another code.

## Accepted and held-out vectors

`generate-vectors.ts` captures `v2/` and `v3/` from the wallet's local Canton setup, and `held-out/` with `--held-out`. The committed `v2/`, `v3/` and `held-out/` vectors came from Canton 3.5.10 on protocol version 35. The scenarios use the `hash-vectors` DAR that `daml/` builds with Daml SDK 3.5.11.

1. Prepare the wallet's Canton setup:

    ```sh
    # in ../../wallet
    pnpm install --frozen-lockfile
    pnpm generate:all
    pnpm script:fetch:canton --network=mainnet
    ```

    `pnpm generate:all` installs `dpm`, the Daml package manager, and downloads the Splice LocalNet, about 800 MB. It took 5-7 minutes in the two capture runs.

2. In terminal 1, start the mock OAuth2 server and Canton:

    ```sh
    # in ../../wallet
    pnpm pm2 start ecosystem.config.js --only mock-oauth2-server
    pnpm start:canton --network=mainnet
    ```

    `pnpm start:canton` keeps running and prints Canton's log. Wait for `WALLET-KERNEL-BOOTSTRAP ParticipantId is:`, which comes once the participant is connected to the synchronizer.

3. In a new terminal 2, so that `dpm` is on its `PATH`, build the DAR and run the generator:

    ```sh
    # in this folder
    (cd daml && dpm build)
    ../../wallet/node_modules/.bin/tsx generate-vectors.ts --execute
    ../../wallet/node_modules/.bin/tsx generate-vectors.ts --held-out --execute
    ```

    The two runs end with:

    ```
    v2: 24 written, v3: 31 written, mismatches: 0, executed: 53 ok, refused as expected: 2
    held-out: 12 written, mismatches: 0, executed: 12 ok, refused as expected: 0
    ```

4. The new files differ from the committed ones, as every run makes new parties, contracts and times. So check `mismatches: 0` and the execution counts, not the files. To go back to the committed vectors:

    ```sh
    git -C ../../wallet checkout -- core/tx-hashing/vectors
    ```

    To keep the new ones instead, run `mutate-vectors.ts` again. Until then the package's mutation test fails.

5. Stop Canton. Its storage is in memory, so the next start begins with an empty ledger.

    ```sh
    # in ../../wallet
    pnpm pm2 delete canton mock-oauth2-server
    ```

Options of `generate-vectors.ts`:

- `--execute`: also executes each transaction, signed over the package's hash. The participant checks the signature against the hash it computes itself. It refuses to execute `create-and-exercise`, which has two roots, as the generator expects.
- `--only <scenario>`: runs one scenario.
- `--held-out`: runs the held-out scenarios and replaces `held-out/`.
- `--v4`: runs the scenarios with V4 and replaces `v4/`, but for its external-call vectors.
- `--external-calls`: runs the external-call scenarios with V4 and adds them to `v4/`. See below.
- `--synchronizer <id>`: the synchronizer to use, if the participant is connected to more than one.
- `VECTORS_DIR=<folder>` in the environment: writes under that folder instead of the wallet's `vectors/`, as for a capture.

A run writes nothing if the package gives another hash than the participant for any prepare response.

## V4 vectors

The wallet's `pnpm start:canton --network=mainnet` starts Canton 3.6.4 with protocol version 36, which V4 needs. With the setup of steps 1 and 2:

```sh
# in this folder
../../wallet/node_modules/.bin/tsx generate-vectors.ts --v4 --execute
```

The run ends with `v4: 31 written, mismatches: 0, executed: 30 ok, refused as expected: 1`.

The external-call scenarios need LF 2.4, which Canton 3.6.4 runs only with dev version support, and an extension service. `canton-external-calls.conf` adds both to the wallet's configuration:

```sh
# in daml-external-calls, terminal 2
dpm install package && dpm build
# in this folder, terminal 3
../../wallet/node_modules/.bin/tsx extension-service.ts
# in ../../wallet, instead of pnpm start:canton
pnpm pm2 delete canton
pnpm pm2 start .canton/3.6.4/bin/canton --name canton --interpreter /bin/bash -- \
    daemon --no-tty --config canton/mainnet/canton.conf \
    --config ../canton-tx-hashing-conformance/generator/canton-external-calls.conf \
    --bootstrap canton/mainnet/bootstrap.sc
# in this folder, once the participant is connected
../../wallet/node_modules/.bin/tsx generate-vectors.ts --external-calls --execute
```

The run ends with `v4: 5 written, mismatches: 0, executed: 5 ok, refused as expected: 0`. The participant calls the service once to prepare each call and once to confirm it, and the service gives the same output both times.

## Changing `HashVectors.daml`

The participant refuses a changed DAR next to the one it has, with the same version or a new one. So after a change, start Canton again: `pnpm start:canton` replaces the running one, with an empty ledger.
