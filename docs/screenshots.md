# Screenshots and visual evidence

These 15 repository images are the canonical submission gallery. Expand each section to follow the user journey. Every path is relative and preserves the original PNG.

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
