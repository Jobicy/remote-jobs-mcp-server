# Publishing a release

Run release commands from the repository directory. Publish the directory with
`npm publish .`; publishing a local `.tgz` can copy its local origin into public
`_resolved` and `_from` metadata.

1. Set the release version in `package.json`, the root package entries in
   `package-lock.json`, and both version fields in `server.json`. Update the
   pinned npm examples in `README.md`.
2. Confirm the publishing account uses the intended public business email:

   ```bash
   npm profile get email
   ```

3. Validate the release:

   ```bash
   npm ci --ignore-scripts
   npm run check
   npm test
   npm run smoke
   npm pack --dry-run
   ```

   Inspect the files being included. The package manifest must contain no local
   filesystem paths or private npm configuration. Validate `server.json` with
   the MCP publisher as well.

4. Publish from the directory:

   ```bash
   npm publish . --access public --tag latest --ignore-scripts
   ```

5. After npm finishes processing the release, inspect its public metadata:

   ```bash
   npm view @jobicy/mcp@<version> version author maintainers _npmUser _resolved _from --json
   ```

   Check that the version and contact details are correct and that no origin
   field contains a local path. Verify installation from the public registry in
   a separate directory. Then advance `main` to the tested release commit; its
   MCP Registry workflow publishes the updated `server.json`.

Published versions cannot be replaced. If an existing version exposes personal
information, request metadata redaction from npm support. Publishing another
version does not remove metadata from an earlier one.
