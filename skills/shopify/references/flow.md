# Flow workflows

---
# Shopify Flow

Build and manage workflows through the Admin GraphQL API and run store operations with Shopify CLI. Use the CLI guidance for setup/execution and Admin guidance for ordinary resource queries.

## Access and operations

Use `unstable`. The schema calls workflows "automations". Reads and writes require approved `write_automations` access and a user context. Ask for the store domain when needed to run an operation.

```bash
shopify store auth --store example.myshopify.com --scopes write_automations --json
```

Follow CLI execution rules. Instructions or draft JSON do not authorize store changes; creating a draft does not authorize activation. Before a mutation, including installing a template, creating test events, or starting a test run, state the target store/workflow.

Use the bundled Admin `unstable` schema for operation details and validation. If it lacks a Flow operation, check against the [public unstable Admin reference](https://shopify.dev/docs/api/admin-graphql/unstable) instead.

| Read | Purpose |
| --- | --- |
| `automationWorkflows` | Search by name, `status:ACTIVE`/`status:INACTIVE`, or `trigger:"<task ID>"`, combined with `AND`. |
| `automationWorkflow(id:, version:)` | Read a workflow; omit version for latest draft, or main if no draft exists. |
| `automationTasks` | Search by text and optional `taskType`. |
| `automationTask(id:)` | Look up a returned versioned task GID. |
| `automationTemplates` | Search template titles and descriptions by text. |
| `automationTemplate(id:)` | Read the chosen template's configuration. |
| `automationEnvironmentPaths` | Find data paths with required `rootType` and natural-language `query`. |
| `automationFlowFileParse(flowFileContent:)` | Parse complete `.flow` contents into `name` and `configuration` without saving. |
| `automationWorkflowRuns(workflowId:)` | List production or test runs, newest first. |
| `automationWorkflowRun(id:)` | Read one run and its step executions (`stepRuns`). |

Task/workflow connections support forward/backward pagination and `reverse`, up to 100 results per page. Templates use connection pagination too. Environment search defaults to 10, maximum 40. Select `pageInfo { hasNextPage endCursor }` for forward searches.

Selection sets that match the schema:

```graphql
query FindTasks($query: String!) {
  automationTasks(first: 10, query: $query) {
    nodes { id taskId version label taskType state connector { name installed installUrl } }
    pageInfo { hasNextPage endCursor }
  }
}
```

```graphql
query ConfigureTask($id: ID!) {
  automationTask(id: $id) {
    taskId version outputPortIds
    configFields { ...FlowTaskConfigField }
    returnFields { name description type typeDefinitions }
  }
}
```

```graphql
query ReadWorkflow($id: ID!, $version: String) {
  automationWorkflow(id: $id, version: $version) {
    id name version versionState activeVersion adminApiVersion tags note configuration
    validationErrors { code message stepId configFieldId }
  }
}
```

Search templates with `nodes { id title description }`, then fetch `configuration` through `automationTemplate(id:)` for the chosen template.

| Mutation | Arguments |
| --- | --- |
| `automationWorkflowCreate` | Required `name`, `configuration`; optional `tags`, `note`. |
| `automationWorkflowUpdate` | Required `id`, `version`; optional `name`, `configuration`, `tags`, `note`. |
| `automationWorkflowActivate` / `automationWorkflowDeactivate` | Required `id`, `version`. |
| `automationWorkflowDelete` | Required `id`; deletes the whole workflow. |
| `automationTemplateInstall` | Required `templateId`; saves an inactive draft linked to the template. |
| `automationTestEventsCreate` | Required `workflowId`, `events` (`name`, `triggerParams`). |
| `automationTestEventUpdate` / `automationTestEventDelete` | Required `id`; update takes optional `name`, `triggerParams`. |
| `automationWorkflowTestRunStart` | Required `workflowId`, `version`, `testEventId`. |

Select `userErrors { field message code }` on every mutation. Read the returned workflow's ID/version, activation state, and `validationErrors { code message stepId configFieldId }` where available. Select `activationErrors` only when about to activate.

```graphql
mutation CreateWorkflow($name: String!, $configuration: JSON!) {
  automationWorkflowCreate(name: $name, configuration: $configuration) {
    automationWorkflow {
      id
      version
      activeVersion
      validationErrors { code message stepId configFieldId }
    }
    userErrors { field message code }
  }
}
```

Put the configuration object directly under the variables' `configuration` key. Write the operation and variables to files, then execute:

```bash
shopify store execute \
  --store example.myshopify.com \
  --version unstable \
  --query-file /tmp/flow-operation.graphql \
  --variable-file /tmp/flow-variables.json \
  --allow-mutations \
  --json
```

Omit `--allow-mutations` for reads.

For `automationFlowFileParse`, pass the original `.flow` contents, including the checksum; do not decode the export yourself. A malformed or unsupported file fails with a GraphQL error rather than a null result.

Check connectors, tasks, resource IDs, and timezone before saving on another store. These APIs can't export, list version history or audit events, start a real run, or validate without saving.

## Build a workflow

Look up tasks and paths only when creating a workflow or changing its logic. Listing, renaming, activating, deactivating, and deleting need only the operations above.

1. **Templates.** Search `automationTemplates` for the merchant's goal, and read a candidate's `configuration` with `automationTemplate` to check the fit. If one fits, install it with `automationTemplateInstall` and adapt that draft instead of building from scratch.
2. **Tasks.** Find the trigger and actions with `automationTasks`. Prefer installed connectors and `MAIN` versions. For each chosen task, read `configFields`, `outputPortIds`, and `returnFields`, and write its `taskId`/`version` into the step's `task_id`/`task_version`.
3. **Field metadata.** Ask for each config field's metadata: validations, options, Liquid/secrets support, allowed resource/path types, query filters, units, and defaults. In the installed skill, append the definitions from `assets/flow/task-config-fields.graphql` and spread `FlowTaskConfigField` under `configFields`; with MCP, select the same metadata from the schema.
4. **Data paths.** Verify every path before using it in a condition, Liquid, path input, loop, or Run Code input. Keep verified paths from existing workflows and templates.
5. **Save and check.** Create the draft, then fix its `validationErrors` by updating that draft. Test it when asked or when a logic change needs checking.

If a search misses, change the query. Page only when a needed match is still missing, with the same query and filters. Don't guess metadata: without store access, use the task/template definitions you were given and say what's unverified.

Flow loads the trigger fields the workflow uses; Get Data is for additional records. Prefer dedicated tasks over API requests, and conditions/Sum/Count over Run Code.

## Environment search and scope

`automationEnvironmentPaths` searches Admin API types, not app-defined types. For app-defined trigger/action outputs, read the task's `returnFields { name type typeDefinitions }` and verify paths against those definitions. An empty environment search does not mean an app field is unavailable.

Pass the Admin type supplied by the trigger/earlier action as `rootType`, such as `Order`, rather than runtime names such as `order` or `getOrderData`. Search from the root available in this workflow: finding a field under `Customer` does not establish a standalone `customer` variable in an order workflow.

```graphql
query FindFields($workflowId: ID, $version: String) {
  automationEnvironmentPaths(
    rootType: "Order"
    query: "customer email"
    workflowId: $workflowId
    version: $version
    first: 10
  ) {
    nodes { path description leafType pathElementsTypes searchCategories }
    pageInfo { hasNextPage endCursor }
  }
}
```

For existing workflows, pass `workflowId` and the version being edited; omit both for new workflows. `version` requires `workflowId`. Batch independent searches with aliases, one root/query per field.

`dataTypeFilter` accepts `ALL`, `LIST`, `SCALAR`, `SCALAR_IN_LIST`, or `SCALAR_OR_SCALAR_IN_LIST`. Start with `ALL` for unknown shapes; use `LIST` for loop inputs and `SCALAR` for paths without lists. Optional `scalarTypes` names scalars/enums; it cannot be empty or combined with `LIST`. Match task `allowedTypes` against results.

Translate merchant words into a few candidate searches: cost → `totalPrice`, `subtotalPrice`, `currentTotalPrice`; location → `defaultAddress`, `shippingAddress`, `country`; purchases → `lineItems`, `product`, `variant`, `quantity`; discounts → `discountCode`, `discountApplications`; stock → `inventoryLevel`, `inventoryQuantity`; timing → `createdAt`, `processedAt`. Read descriptions to distinguish meanings such as original/current totals. Interpret `path`, `leafType`, `pathElementsTypes`, and `searchCategories` together: scalar leaves can sit inside lists. `SCALAR_IN_LIST` needs list operators; `LIST` needs iteration; `ALL` alone can require checking nested lists. Segment types omit full list/nullability signatures.

Search discovers schema paths, not records or step scope. Confirm the trigger/earlier action supplies the root on the same branch. Action outputs depend on return metadata, configuration, and the step's actual output name; preserve names and verify suffixes for repeated tasks. Search does not establish Run Code fields, analytics columns, or patches. Results such as `order.metafield` need arguments configured before use.

Runtime paths are direct camelCase fields, without `edges`/`nodes`/`node`. Output names commonly follow the step, such as `getOrderData`, `sendAdminApiRequest`, `count`, `sum`, and `runCode`; repeated tasks can take numeric suffixes. ForEach item variables exist only within `loop_body`, never through `after` or another branch; `order.lineItems` commonly binds `lineItemsForeachitem`, and a `getOrderData` list binds `getOrderDataForeachitem`. For unknown-path errors, recheck the relevant schema/type definitions, root, list traversal, outputs, and patches; leave unverifiable fields unfinished.

## Configuration

Validate structure against the [workflow JSON schema](https://shopify.dev/flow/workflow-configuration/unstable/schema.json), bundled in the installed skill as `assets/flow/workflow_structure_schema.json`. It checks structure only. Also:

- `__metadata.version` is `0.1`. Include `root.steps`, `root.links`, and `root.patched_fields`. Name, tags, and note are mutation arguments, not configuration.
- Step IDs are unique readable strings such as `order_created` or `add_vip_tags`. When a task is used twice, name each step for what it does. Include `task_id`, `task_version`, uppercase `task_type`, and `config_field_values`. Omit step `name`, or match the task label with an optional `(n)` suffix. Keep IDs on edits: an ID reused for a different task is rejected, so a replaced task needs a new ID and new links. The server lays out steps and keeps each step's description and note by ID.
- Links use `from_step_id`, `from_port_id`, `to_step_id`, `to_port_id`. Source ports come from `outputPortIds`: usually `output`, conditions `true`/`false`, ForEach `loop_body`/`after`. Destinations use `input`.
- Branches cannot rejoin: give each branch its own copy of a shared next step.
- Config values are strings; JSON-encode arrays and objects inside them. A path input takes `order.id` without Liquid. Leave other null/default values alone.
- A complete workflow has one trigger and a reachable action. Incomplete drafts save with validation errors.

For example, Add order tags can use `{"config_field_id":"order_id","value":"order.id"}` and `{"config_field_id":"tags","value":"[\"vip\"]"}` after checking metadata. The installed skill bundles `assets/flow/order-created-add-order-tags.json` and `assets/flow/order-created-conditional-tags.json`; verify task versions and connectors before using them.

## Conditions

Conditions use Flow's DSL in the string `condition` config field, with paths/literals and parentheses. Reads omit a blank condition; omit the entry rather than sending an empty string, which is rejected. Operators:

- Scalars: `==`, `!=`, `>`, `>=`, `<`, `<=`.
- Strings: `start_with?`, `end_with?`, `include?` and their `not_` forms; `in?`/`not_in?` for comma-separated literals.
- Missing values: `empty_or_nil?`/`not_empty_and_not_nil?` for strings; `nil?`/`not_nil?` for other scalars.
- Lists: `any?`, `all?`, `none?`; combinations: `&&`, `||`.

String comparisons ignore case. `include?` and the other string operators test one string, never a list; test list membership with `any?`, `all?`, or `none?` over the items. Use numeric/boolean literals and ISO 8601 dates. `in?`/`not_in?` take one quoted string: a JSON array such as `'["1","2"]'`, which is the form reads return, or a comma-separated list such as `'1,2,3'`. Numbers compare numerically. Use one kind of logical operator at the top level, either `&&` or `||`; split mixed AND/OR logic into separate conditions. Do not put Liquid or JavaScript in conditions.

```text
(order.totalPrice > 100)
(order.note include? 'urgent')
(order.name in? '#1001,#1002')
(order.customer.firstName not_empty_and_not_nil?)
(order.tags any? |tags_item| (tags_item == 'vip'))
(order.lineItems any? |lineItems_item| (lineItems_item.product.tags any? |tags_item| (tags_item == 'presale')))
```

## Liquid and patches

Use Liquid only in fields whose metadata supports it. Flow's Liquid data model differs from theme Liquid, and theme validators do not check Flow paths. Output scalar properties and iterate object lists with `{% for item in order.lineItems %}`. Do not serialize whole Flow objects with `| json`, index lists with `[0]`, or use `.first`, `.last`, `.empty?`, or `.size`. Count projected scalars: `{{ order.lineItems.id | size }}`. Assign filtered values before `if` comparisons; escape scalar values correctly in JSON.

`date_minus`/`date_plus` take day, week, month, or year units, e.g. `{{ scheduledAt | date_minus: "1 day" }}`; they are Liquid filters, not condition operators. Look up the shop timezone. Hash filters include `md5`, `sha1`, `sha256`, `blake3`, `hmac_sha1`, `hmac_sha256`; use supported secret handling for HMAC keys.

Fields with arguments need a `root.patched_fields` entry. Look up signatures and reuse equivalent patches:

```json
{"field":"metafield","arguments":{"namespace":"custom","key":"loyalty_tier"},"handle":"loyaltyTier","patched_type":"CUSTOMER","merchant_configured":true}
```

The handle becomes `customer.loyaltyTier.value`. Variant patches use `PRODUCT_VARIANT`. Keep verified existing types. Use task metadata to tell metaobject definition IDs from entry IDs/handles. Use the Custom Data guidance to create or change definitions.

## Task patterns

- **Scheduled time:** recurrence is a JSON-encoded array of RRULE strings with a future `DTSTART` and IANA timezone. Decoded form: `DTSTART;TZID=America/Toronto:YYYYMMDDTHHMMSS\nRRULE:FREQ=DAILY;INTERVAL=1;WKST=MO`. Use a future start and keep the newline through both JSON layers. Intervals range from 10 minutes to one year.
- **Get Data:** returns at most 100 records, even when you expect one, and more can match than it returns. Iterate with ForEach or list operators; never assume one object or select `[0]`. Use discovered `queryFilters`, presets, and sort/limit rules. An unsupported filter can be ignored, which widens the results. Check resource-specific search/ID formats, quote values with spaces, and use ISO dates.
- **ForEach:** input `listpath` is a verified list path without Liquid braces. `loop_body` runs per item; `after` runs once all items finish.
- **Send Admin API Request:** verify the mutation at the workflow's `adminApiVersion`, which can differ from `unstable`. The config value is a JSON-encoded object with the mutation `name` and JSON argument text in `blob`, e.g. `{"name":"customerUpdate","blob":"{\"input\":{\"id\":\"{{ order.customer.id }}\",\"note\":\"Reviewed\"}}"}`, not a GraphQL operation. Begin/edit/commit calls need separate ordered actions with verified returned IDs; use ForEach `after` when commit must follow all iterations.
- **HTTP:** follow metadata for URL, method, body, and retry/fail/ignore behavior. Headers are a JSON-encoded array of pairs, e.g. `[["Content-Type","application/json"]]`. Flag missing endpoints or credentials and keep the workflow inactive until they're filled in.
- **Email:** internal email is for staff. Customer email needs a suitable connector, never a staff-email substitute. These APIs can't install apps or set up marketing templates: tell the merchant what's needed (for an app, `connector.installUrl`) instead of repeatedly editing the draft. Use task defaults for hardcoded fields.
- **Run Code:** `input` is a GraphQL query against Flow's environment; `script` is synchronous JavaScript exporting `default function main(input)`; `output_schema` is SDL defining `Output`. For example, select `order { lineItems { quantity } }`, return `{total: input.order.lineItems.reduce((n, item) => n + item.quantity, 0)}`, and define `type Output { total: Int! }`; read it as `runCode.total`. Admin/Functions validators do not check it. No async, timers, fetch, or imports. The clock is fixed, so pass any needed timestamp through the input query.
- **Analytics:** use the ShopifyQL guidance. Results are a `rows` list; loop before reading row fields. Verify columns for the exact query through metadata, a template, or results, not generic task return fields or the Admin schema.

## Edit, activate, and delete

Read the current configuration before changing logic. An update replaces the whole configuration, so keep the steps, links, patches, names, and manual edits you didn't touch. Draft edits keep the same `version`, so the version check can't catch a concurrent edit: reread right before replacing. On `OUTDATED_WORKFLOW`, reread and reapply if it still makes sense. For name, tags, and note, send only what was asked.

Before activating, read the target version's `validationErrors` and `activationErrors`. Activation fails while either has entries. Fix validation errors in the configuration. Activation errors are about the store, not the configuration: keep the app, task, or resource the merchant chose. Tell them what's needed (install the app from the task's `connector.installUrl`, supply the missing resource, or upgrade the plan) and substitute only if they agree. On `WORKFLOW_VALIDATION_INCOMPLETE`, reread before retrying. Call a workflow active only when the returned `activeVersion` matches the one you activated.

Deactivate the version in `activeVersion`, which can differ from the latest draft. That cancels its runs, though an executing action can finish. Confirm `activeVersion` is null before saying the workflow is off. Delete only works on inactive workflows; ask before deactivating one to delete it.

Check transport failures, GraphQL errors, and `userErrors` separately. On `ENTITY_ALREADY_LOCKED`, wait briefly, reread, and retry once. If a timeout leaves the outcome unclear, read the store before retrying. Never retry a create on your own or delete something to make up for a failure.

## Test runs

A test run replays a saved test event against the latest version with side-effect steps stubbed. Order, draft order, product, and customer created triggers can also run from the resource's **More actions → Run Flow Automation** menu, which executes real actions.

1. Read the workflow's `testEvents` and `trigger { testEventSchema }`. If no event fits, create one with `automationTestEventsCreate`; its `triggerParams` must match that schema.
2. Start `automationWorkflowTestRunStart` with the latest `version` and the event's ID. It returns a run ID, not a result.
3. Poll `automationWorkflowRun` with backoff until `status` is final, then read `stepRuns` for each step's `status` and `error`. `COMPLETED` runs can contain failed steps. Retry `stepRuns` on `UNAVAILABLE`. If `status` isn't final after four minutes, or `stepRuns` returns `ACCESS_DENIED`, stop: report the run as unresolved and offer a new one.

To diagnose a live workflow, read its production runs with `automationWorkflowRuns` the same way. Run reads have a per-request budget; see the field descriptions.

## Report

Report what changed, the workflow ID and version, whether the result is draft JSON, a saved draft, or active, what was validated or tested, and any errors or setup still left.
