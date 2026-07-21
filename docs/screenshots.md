# Screenshots and visual evidence

These 27 repository images are the canonical submission gallery. Expand each section to follow the user journey. Every path is relative and preserves the original PNG.

<details open>
<summary><strong>Angular Web / PC screenshots</strong></summary>
<br/>

<table>
  <tr>
    <td width="50%" align="center">
      <img src="../Images/web/Login_PC.png" alt="Angular Web sign-in page with password visibility control" width="100%"/>
      <br/><sub><strong>1. Sign in</strong> — Normal-user authentication and password visibility.</sub>
    </td>
    <td width="50%" align="center">
      <img src="../Images/web/Register_PC.png" alt="Angular Web registration page with password confirmation" width="100%"/>
      <br/><sub><strong>2. Register</strong> — Password confirmation and independent visibility controls.</sub>
    </td>
  </tr>
  <tr>
    <td width="50%" align="center">
      <img src="../Images/web/HomePage_PC.png" alt="Angular Web conversation workspace" width="100%"/>
      <br/><sub><strong>3. Conversations</strong> — Group timeline, image messages, and composer.</sub>
    </td>
    <td width="50%" align="center">
      <img src="../Images/web/CreateGroup_PC.png" alt="Angular Web create-group dialog" width="100%"/>
      <br/><sub><strong>4. Create group</strong> — Group naming and multi-member selection.</sub>
    </td>
  </tr>
  <tr>
    <td width="50%" align="center">
      <img src="../Images/web/MenuAction_PC.png" alt="Angular Web owner-only group member menu" width="100%"/>
      <br/><sub><strong>5. Member actions</strong> — Compact owner-only Remove and Transfer menu.</sub>
    </td>
    <td width="50%" align="center">Normal members do not receive the owner action control.</td>
  </tr>
  <tr>
    <td width="50%" align="center">
      <img src="../Images/web/AI_Assistant_PC.png" alt="Angular Web group chat showing the active MCP AI Assistant" width="100%"/>
      <br/><sub><strong>6. AI Assistant</strong> — Active-assistant indicator, MCP information panel, cross-client messages, and the persisted assistant join event.</sub>
    </td>
    <td width="50%" align="center">
      <img src="../Images/web/AI_Images_PC.png" alt="Angular Web AI-assisted image dialog showing provider availability" width="100%"/>
      <br/><sub><strong>7. AI image workflow</strong> — Prompt dialog, retry control, request-cost notice, and the safe provider-not-configured state.</sub>
    </td>
  </tr>
</table>

</details>

<details open>
<summary><strong>Flutter Android / iOS screenshots</strong></summary>
<br/>

<table>
  <tr>
    <td width="33%" align="center">
      <img src="../Images/flutter/Login_Mobile.png" alt="Flutter Mobile sign-in screen" width="220"/>
      <br/><sub><strong>1. Sign in</strong></sub>
    </td>
    <td width="33%" align="center">
      <img src="../Images/flutter/Register_Mobile.png" alt="Flutter Mobile registration screen" width="220"/>
      <br/><sub><strong>2. Register</strong></sub>
    </td>
    <td width="33%" align="center">
      <img src="../Images/flutter/HomePage_Mobile.png" alt="Flutter Mobile conversation list" width="220"/>
      <br/><sub><strong>3. Conversations</strong></sub>
    </td>
  </tr>
  <tr>
    <td width="33%" align="center">
      <img src="../Images/flutter/CreateGroup_Mobile.png" alt="Flutter Mobile create-group flow" width="220"/>
      <br/><sub><strong>4. Create group</strong></sub>
    </td>
    <td width="33%" align="center">
      <img src="../Images/flutter/BoxChat_Mobile.png" alt="Flutter Mobile realtime chat thread" width="220"/>
      <br/><sub><strong>5. Chat thread</strong></sub>
    </td>
    <td width="33%" align="center">
      <img src="../Images/flutter/MenuAction_Mobile.png" alt="Flutter Mobile owner group member menu" width="220"/>
      <br/><sub><strong>6. Member actions</strong></sub>
    </td>
  </tr>
  <tr>
    <td width="33%" align="center">
      <img src="../Images/flutter/AI_JoinGroup_Mobile.png" alt="Flutter Mobile group thread after the MCP AI Assistant joins" width="220"/>
      <br/><sub><strong>7. MCP group join</strong> — Active-assistant state, Web/Mobile messages, and the persisted assistant join event.</sub>
    </td>
    <td width="33%" align="center">
      <img src="../Images/flutter/AI_Assistant_Mobile.png" alt="Flutter Mobile AI Assistant information dialog" width="220"/>
      <br/><sub><strong>8. AI Assistant details</strong> — Explains the authorized MCP client boundary and supported assistant actions.</sub>
    </td>
    <td width="33%" align="center">
      <img src="../Images/flutter/AI_Images_Mobile.png" alt="Flutter Mobile AI image composer showing provider availability" width="220"/>
      <br/><sub><strong>9. AI image workflow</strong> — Mobile prompt sheet, retry action, request-cost notice, and safe unavailable state.</sub>
    </td>
  </tr>
</table>

</details>

<details open>
<summary><strong>MCP Inspector screenshots</strong></summary>
<br/>

<table>
  <tr>
    <td colspan="2" align="center">
      <img src="../Images/MCP/MCP_HomePage.png" alt="Connected MCP Inspector showing the Realtime Chat server tools and request history" width="100%"/>
      <br/><sub><strong>1. Connected MCP server</strong> — Successful initialization, tool discovery, and the three Realtime Chat MCP capabilities.</sub>
    </td>
  </tr>
  <tr>
    <td width="50%" align="center">
      <img src="../Images/MCP/MCP_ListChat_1.png" alt="MCP Inspector list chat conversations tool inputs and annotations" width="100%"/>
      <br/><sub><strong>2. List conversations request</strong> — Read-only, idempotent tool with pagination and conversation-type filtering.</sub>
    </td>
    <td width="50%" align="center">
      <img src="../Images/MCP/MCP_ListChat_2.png" alt="MCP Inspector structured list chat conversations response" width="100%"/>
      <br/><sub><strong>3. List conversations response</strong> — Authoritative structured conversation metadata returned by the Integration API boundary.</sub>
    </td>
  </tr>
  <tr>
    <td width="50%" align="center">
      <img src="../Images/MCP/MCP_GetChat_1.png" alt="MCP Inspector get chat thread tool inputs and annotations" width="100%"/>
      <br/><sub><strong>4. Retrieve thread request</strong> — Conversation ID, cursor, and limit inputs for deterministic message paging.</sub>
    </td>
    <td width="50%" align="center">
      <img src="../Images/MCP/MCP_GetChat_2.png" alt="MCP Inspector structured get chat thread response" width="100%"/>
      <br/><sub><strong>5. Retrieve thread response</strong> — Ordered persisted messages include the Angular Web and Flutter Mobile demonstration content.</sub>
    </td>
  </tr>
  <tr>
    <td width="50%" align="center">
      <img src="../Images/MCP/MCP_JoinGroup_1.png" alt="MCP Inspector join group chat tool input and annotations" width="100%"/>
      <br/><sub><strong>6. Join group request</strong> — Explicit additive write action with an idempotent membership contract.</sub>
    </td>
    <td width="50%" align="center">
      <img src="../Images/MCP/MCP_JoinGroup_2.png" alt="MCP Inspector validated structured join group chat response" width="100%"/>
      <br/><sub><strong>7. Join group response</strong> — Schema-valid structured result records the configured assistant membership and persisted join message.</sub>
    </td>
  </tr>
</table>

</details>

<details open>
<summary><strong>Docker and private media infrastructure</strong></summary>
<br/>

<table>
  <tr>
    <td width="50%" align="center">
      <img src="../Images/Docker/Docker_containers.png" alt="Docker Desktop showing local Realtime Chat infrastructure" width="100%"/>
      <br/><sub><strong>Docker runtime</strong> — n8n, its database, report server, and media services.</sub>
    </td>
    <td width="50%" align="center">
      <img src="../Images/MinIO/MinIO.png" alt="MinIO console showing the private Realtime Chat media bucket" width="100%"/>
      <br/><sub><strong>Private media</strong> — Server-managed bucket and objects; clients have no storage credentials.</sub>
    </td>
  </tr>
</table>

</details>

## n8n Workflow Automation

<details open>
<summary><strong>n8n daily summary automation</strong></summary>
<br/>

<table>
  <tr>
    <td align="center">
      <img src="../Images/n8n%20workflow/n8n_Workflow1.png" alt="n8n daily chat summary workflow editor and canvas" width="100%"/>
      <br/><sub><strong>Workflow editor</strong> — Manual/scheduled orchestration for the Integration API, Ollama, Sheets, and HTML report.</sub>
    </td>
  </tr>
  <tr>
    <td align="center">
      <img src="../Images/n8n%20workflow/n8n_Workflow2.png" alt="n8n execution history showing a successful daily summary run" width="100%"/>
      <br/><sub><strong>Successful execution evidence</strong> — The execution history visibly records a completed local run.</sub>
    </td>
  </tr>
</table>

</details>

- [Inspect the importable workflow JSON](../automation/n8n/realtime-chat-daily-summary.json)
- [Read the complete n8n workflow guide](n8n-chat-summary-workflow.md)

## External evidence

The approved, public read-only reviewer evidence is the [Realtime Chat Google Sheets workbook](https://docs.google.com/spreadsheets/d/1cDGyZVVe_jo4JZi6PDkPe3ksoMnDZ1O3TjqEvgEbgSg/edit?usp=sharing):

- `ThreadSummaries`: one row per processed conversation;
- `DailySummary`: 24-hour totals, overall summary, and report URL;
- `WorkflowRuns`: status, counts, model, duration, and safe error text.

The workbook is output evidence, not a credential store. The HTML report remains local at `http://localhost:8088` unless separately deployed.

Return to the [README](../README.md), [Testing](testing.md), or [Assignment traceability](assignment-traceability.md).
