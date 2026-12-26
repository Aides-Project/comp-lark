# Regional access review · 分区接入核查

These are the host adapter’s requested mappings. Each approval must cover its own app, scopes, tenant, region and environment. The package cannot register an application or supply credentials. Both live registrations, tenant tests and store approvals remain pending.

下表为宿主适配器需要核对的权限映射。应用、权限、租户、区域和环境均需分别审核。组件不能代办注册或提供凭据。双区均未完成真实注册、企业实测和商店审批。

| Operation / 操作 | Host grant / 宿主授权 | Feishu / 飞书 | Lark |
| --- | --- | --- | --- |
| User sign-in and refresh / 用户登录与刷新 | Required / 必需 | [offline_access](https://open.feishu.cn/document/authentication-management/access-token/get-user-access-token) | [offline_access](https://open.larksuite.com/document/authentication-management/access-token/get-user-access-token) |
| Folder / 目录 | folder.read | [space:document:retrieve](https://open.feishu.cn/document/server-docs/docs/drive-v1/folder/list) | [drive:drive:readonly](https://open.larksuite.com/document/server-docs/docs/drive-v1/folder/list) |
| Read blocks / 阅读文档 | docs.read | [docx:document:readonly](https://open.feishu.cn/document/server-docs/docs/docs/docx-v1/docx-overview) | [docx:document:readonly](https://open.larksuite.com/document/server-docs/docs/docs/docx-v1/docx-overview) |
| Append / 追加段落 | docs.write | docx:document:write_only | docx:document |
| Base / 表格读取 | base.read | [bitable:app:readonly](https://open.feishu.cn/document/server-docs/docs/bitable-v1/app-table-record/list) | [bitable:app:readonly](https://open.larksuite.com/document/server-docs/docs/bitable-v1/app-table-record/list) |
| Add a row / 新增记录 | base.create | [base:record:create](https://open.feishu.cn/document/server-docs/docs/bitable-v1/app-table-record/create) | [base:record:create](https://open.larksuite.com/document/server-docs/docs/bitable-v1/app-table-record/create) |
| Edit a cell / 修改单元格 | base.update | [base:record:update](https://open.feishu.cn/document/server-docs/docs/bitable-v1/app-table-record/update) | [base:record:update](https://open.larksuite.com/document/server-docs/docs/bitable-v1/app-table-record/update) |

Every operation requires folder read access. An append also needs document read and write. A record change also needs Base read and the corresponding write grant. A widget only uses records. Only the native workspace can make changes.

全部操作均需目录读取。追加段落还需文档读写。变更记录还需表格读取及对应写入权限。小组件仅查询记录，只有原生工作区能发起修改。

## Operator checklist

1. Prepare separate authorized [Feishu](https://open.feishu.cn/document/quickly-develop-a-web-app-nodejs/step-1-create-app) and [Lark](https://open.larksuite.com/document/home/introduction-to-custom-app-development/self-built-application-development-process) test tenants. Confirm organization and publisher identity, residency, plan, administrator permission, expiry, review owner and permitted test users. Use synthetic data and separate test and production applications. Check [Feishu distribution](https://open.feishu.cn/document/isv-guides/publish-your-app/publishing-guidelines) and [Lark distribution](https://open.larksuite.com/document/home/app-types-introduction/self-built-apps-and-store-apps) separately.
2. Bind the approved Feishu deployment to `open.feishu.cn` and Lark to `open.larksuite.com`. Use distinct reviewed relay deployments. The upstream redirect is the approved HTTPS issuer with path `/oauth/v1/{environment}/{id}/{review}/callback`. The desktop redirect is `http://127.0.0.1:{port}/oauth/{id}`. Use the correct product ID, `feishu` or `lark`. Verify the one-use callback, PKCE, issuer, client, selected scopes, tenant and user before admitting a session. The upstream secret stays with the relay. Deny missing or expired reviews, application tokens, personal token entry, redirects and fallback identities.
3. Test the same names and IDs in both regions. Check the signed-in `tenant_key:open_id` and allow only direct files in an authorized folder. Verify that a swapped link, preview or account fails. Try a folder-only user, an administrator refusal and an independently revoked region. Keep the other connection usable. Reconnect explicitly and reject old previews.
4. In each region, verify pagination and single-block lookup, then decline an append and check the original document. Change the revision before approval and verify rejection. Reopen the latest revision, submit one paragraph and check the resulting block. A paragraph can contain up to 4,000 UTF-8 bytes. Recheck before further changes if disconnected.
5. Choose a Base, table and view, then confirm the visible fields. If the view omits its visibility metadata, stop. The adapter accepts explicit `hidden_fields: null` or an array of hidden field IDs. Use nonempty plain text, a number, existing option IDs, UTC milliseconds, a boolean or `me` for the current person only. Reconfirm labels and options on change. Never clear an absent cell. Try a renamed field and a removed record. An update requires the original value and current row version. Base edits have no atomic compare-and-set guarantee.
6. Approve one new row, then interrupt the receipt for a second row. Verify each once using the same tenant and original table. Ensure the other region stayed unchanged. Disconnect and revoke the grant. Confirm old bindings, queued work and stale previews cannot access data. Never copy tenant data into logs or Chat.

[Feishu remote MCP](https://open.feishu.cn/document/mcp_open_tools/end-user-use-remote-mcp-server) and [Lark OpenAPI MCP](https://open.larksuite.com/document/uAjLw4CM/ukTMukTMukTM/mcp_integration/mcp_installation) have separate enrollment and tool reviews. This package has no MCP operations. Keep both disabled until the respective administrator, issuer, audience, tools and purposes are reviewed and independently tested. Never reuse an OpenAPI credential there.

## 管理员核查

1. 分别准备获准的飞书与 Lark 测试企业，核实发行主体、数据驻留、套餐、管理员权限、审查有效期及获准测试用户。只用合成数据，测试与正式应用分开。发行审核分区办理。
2. 飞书对应 `open.feishu.cn`，Lark 对应 `open.larksuite.com`，使用不同的受审授权中继。按上方回调路径分别填入 `feishu` 或 `lark`。核对一次性回调、PKCE、签发方、客户端、授权范围、租户和用户。上游机密仅由中继持有。未审核、过期、应用令牌、手填令牌或跨区替代身份均拒绝。
3. 在两区使用同名对象和相同标识，核对登录主体 `tenant_key:open_id`，只访问获准目录的直属文件。交换链接、预览及账号，确认都被拒绝。测试只读目录、管理员禁用以及独立撤权，另一来源仍可使用。重新连接后旧预览应失效。
4. 逐区验分页、按块定位、拒绝追加后原文不变及旧修订提交被拒。重新打开最新修订并追加一段最多 4,000 个 UTF-8 字节的文字，核对新块。断线后先核对再继续。
5. 选表、视图并核对字段可见性。缺失可见性信息立即停止。适配器接受显式 `hidden_fields: null` 或隐藏字段标识数组。可填写非空纯文本、数字、已有选项标识、UTC 毫秒时间戳、布尔值或本人 `me`。字段或选项变化后重新核对，不清空缺失值。测试字段改名和记录移出视图。修改须带原值和当前行版本，仍有远端并发风险。
6. 逐次批准两条新增，第二条模拟回执中断。回到同一租户原表核对两条均只写入一次，另一区不变。断开账号、撤销授权，核查旧绑定、待办操作和过期预览均不能再访问。禁止向日志和聊天复制企业内容。

飞书远程 MCP 和 Lark OpenAPI MCP 必须分区审核，当前组件未声明相关操作。管理员、签发方、受众、工具与用途均需独立核验，未获批前保持关闭。严禁复用 OpenAPI 凭据。
