# Lark

[简体中文](README.zh-Hans.md)

## Overview

Find meeting notes in a Feishu or Lark folder and follow up in a Base. Choose the region that owns the work. You can connect either region on its own and revoke it independently.

## Features

- Search direct document and Base titles in one selected folder. Search covers the current page. Check additional pages before deciding a file is missing. Shortcuts, subfolders and embedded content stay outside the search.
- Read document blocks or locate a block by ID. Review the current title and revision to append one paragraph of your own text.
- Choose a Base, table, view and field. Filter a page by title or value. Add a record or update one cell at a time. Missing cells, formulas, attachments and rich text stay protected.
- Show up to six records from a saved follow-up view in its regional widget. The view determines which records count as follow-ups. In **Edit widgets**, preview either region with fictional records. Small shows one record, medium (the default) up to three and large up to six. Previewing never opens a folder or reads your Base.

## Getting started

1. Check that your host has an approved connection for your region. If approval is missing, ask the workspace administrator to review the [regional setup](docs/access.md). Live registration is still pending.
2. Enable Lark in your Area. Choose **Feishu** for mainland China or **Lark** for the international service. Sign in with your own work account. Start with folder access.
3. Bind one approved folder per line. Enter `feishu.TENANT_KEY.FOLDER_TOKEN` or `lark.TENANT_KEY.FOLDER_TOKEN`. Use your account’s tenant key and the identifier after `/drive/folder/` in the folder link. Ask the tenant administrator for the key if needed. Never paste the whole URL or an access token.
4. Open **Feishu workspace** or **Lark workspace**. Enter the folder reference, leave the name blank and select **Find files**. To narrow the results, enter part of a name. Add document or Base read access as needed. Enable each write separately.
5. To set up **Feishu follow-ups** or **Lark follow-ups**, choose a Base, table and saved follow-up view under that connection. Enter the folder reference, Base file ID, table ID (`tbl…`) and view ID (`vew…`) in the widget. Check the local refresh time. A record ID can stand in for a missing title. To see more, open the widget heading and select that view again. Only folder and Base read access are needed.

## Examples

Ask “Find this week’s minutes and add the two actions I choose to our follow-up table.” The Skill guides you to the matching native workspace. Read the minutes there. Confirm the account, tenant and target audience. Enter only your own approved action text. Review each row, approve it and check its record ID and value before continuing. Collaborators may see edits, receive notifications or trigger workflows.

To change a due date, choose the record and date field. Check the old value, the new instant and the time zone. If the field changed, reload it and review again. Base can still receive simultaneous remote edits. If a receipt is missing, pause and check the same document or table before considering another approval. A changed row can leave a filtered view. Never resubmit an uncertain change automatically.

## Requirements

Use Aides 0.8.6 or later on both the workspace host and client with native service groups and an internet connection. Each region needs its own reviewed user OAuth application, administrator approval, tenant policy and suitable account. Plan limits and any fees depend on your organization. Aides does not subscribe you to a plan. This package has no live tenant approval or store listing.

## Permissions

The host sends requests only to the selected service. Folder access lists direct files. Document read and append, Base read, record creation and cell updates have separate grants. No app identity or other region can replace a denied user grant. An outage or rate limit leaves results incomplete. Wait before refreshing the same source.

Results are for native display. The Skill cannot see them, call the connector or forward them. Model processing, indexing, embeddings, long-term copies, background automation and cross-service transfers are disabled. To stop, disable that connection in the Area, disconnect the account in Aides and withdraw the app grant at the provider. Check the other region separately. This does not delete remote documents or undo edits.

## Development

Use Node.js 24.12 or later. For this unreleased source, set AIDES_COMPONENT_CLI to the absolute path of cli/index.mts in a tools checkout supporting connectors/ and widgetPresentation v1. The [pinned CI revision](https://github.com/Aides-Project/components/tree/62a415fbe88026cf3556d43ffaf778fe7aac7020) predates these changes. Use the CLI and SDK together from the compatible checkout. See the [review checklist](docs/access.md). Before installation, check that `inspect` lists service v1, ecosystemServices v2 and serviceGroups v1 plus the widgetPresentation v1 display capability under hostRequirements.

~~~sh
node "$AIDES_COMPONENT_CLI" inspect
node "$AIDES_COMPONENT_CLI" validate
node "$AIDES_COMPONENT_CLI" locales
node "$AIDES_COMPONENT_CLI" test component test/fixtures/contracts.json
node --test 'test/*.test.mjs'
node "$AIDES_COMPONENT_CLI" publication check
node "$AIDES_COMPONENT_CLI" publication check --version 1.0.0
node "$AIDES_COMPONENT_CLI" package
node "$AIDES_COMPONENT_CLI" verify dist/*.zip dist/*.sha256
~~~

Install the verified ZIP only in a disposable test workspace using the isolated test catalog. Check each region alone and both together, then remove the installation. Before any authorized release, validate again with a published, approved tools revision.

To check a disposable debug host, set AIDES_DEBUG_SERVER to the absolute path of a compatible debug AidesServer and run both commands below. The checks use separate temporary workspaces and synthetic folder references. They expect both regional registrations to be unavailable and never open a login flow.

~~~sh
node test/isolated.mjs dist/lark-1.0.0.zip
node test/isolated.mjs dist/lark-1.0.0.zip --international-first
~~~

## Contributing

Follow the [contribution guide](CONTRIBUTING.md). Use synthetic records. Test matching names in both regions, incorrect links, revoked access, changed revisions, renamed fields and missing receipts. Check the [release notes](CHANGELOG.md) and translated guide together.

## License

[MIT](LICENSE) applies to this component. Each service retains its own terms.
