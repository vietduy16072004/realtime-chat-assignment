using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using RealtimeChat.Application.Features.Conversations.AddGroupMember;
using RealtimeChat.Application.Features.Conversations.CreateDirectConversation;
using RealtimeChat.Application.Features.Conversations.CreateGroupConversation;
using RealtimeChat.Application.Features.Conversations.GetConversation;
using RealtimeChat.Application.Features.Conversations.LeaveGroup;
using RealtimeChat.Application.Features.Conversations.ListConversations;
using RealtimeChat.Application.Features.Conversations.RemoveGroupMember;
using RealtimeChat.Application.Features.Conversations.TransferGroupOwnership;
using RealtimeChat.Application.Features.Conversations.UpdateGroupTitle;
using RealtimeChat.Contracts.Conversations;

namespace RealtimeChat.Api.Controllers;

[ApiController]
[Authorize]
[Route("api/conversations")]
public sealed class ConversationsController(
    CreateDirectConversationHandler createDirect,
    CreateGroupConversationHandler createGroup,
    ListConversationsHandler list,
    GetConversationHandler get,
    UpdateGroupTitleHandler updateTitle,
    AddGroupMemberHandler addMember,
    RemoveGroupMemberHandler removeMember,
    TransferGroupOwnershipHandler transferOwnership,
    LeaveGroupHandler leaveGroup) : ControllerBase
{
    [HttpPost("direct")]
    public async Task<ActionResult<ConversationDetailResponse>> CreateDirect(
        CreateDirectConversationRequest request,
        CancellationToken cancellationToken)
    {
        var result = await createDirect.HandleAsync(
            new CreateDirectConversationCommand(request.OtherUserId), cancellationToken);
        return result.WasCreated
            ? CreatedAtAction(nameof(Get), new { conversationId = result.Conversation.Id }, result.Conversation)
            : Ok(result.Conversation);
    }

    [HttpPost("groups")]
    public async Task<ActionResult<ConversationDetailResponse>> CreateGroup(
        CreateGroupConversationRequest request,
        CancellationToken cancellationToken)
    {
        var response = await createGroup.HandleAsync(
            new CreateGroupConversationCommand(request.Title, request.MemberUserIds), cancellationToken);
        return CreatedAtAction(nameof(Get), new { conversationId = response.Id }, response);
    }

    [HttpGet]
    public async Task<ActionResult<IReadOnlyList<ConversationSummaryResponse>>> List(
        CancellationToken cancellationToken) =>
        Ok(await list.HandleAsync(cancellationToken));

    [HttpGet("{conversationId:guid}")]
    public async Task<ActionResult<ConversationDetailResponse>> Get(
        Guid conversationId,
        CancellationToken cancellationToken) =>
        Ok(await get.HandleAsync(conversationId, cancellationToken));

    [HttpPatch("{conversationId:guid}/title")]
    public async Task<ActionResult<ConversationDetailResponse>> UpdateTitle(
        Guid conversationId,
        UpdateGroupTitleRequest request,
        CancellationToken cancellationToken) =>
        Ok(await updateTitle.HandleAsync(conversationId, request.Title, cancellationToken));

    [HttpPost("{conversationId:guid}/members")]
    public async Task<ActionResult<ConversationDetailResponse>> AddMember(
        Guid conversationId,
        AddGroupMemberRequest request,
        CancellationToken cancellationToken) =>
        Ok(await addMember.HandleAsync(conversationId, request.UserId, cancellationToken));

    [HttpDelete("{conversationId:guid}/members/{userId:guid}")]
    public async Task<IActionResult> RemoveMember(
        Guid conversationId,
        Guid userId,
        CancellationToken cancellationToken)
    {
        await removeMember.HandleAsync(conversationId, userId, cancellationToken);
        return NoContent();
    }

    [HttpPost("{conversationId:guid}/transfer-ownership")]
    public async Task<IActionResult> TransferOwnership(
        Guid conversationId,
        TransferGroupOwnershipRequest request,
        CancellationToken cancellationToken)
    {
        await transferOwnership.HandleAsync(
            conversationId, request.NewOwnerUserId, cancellationToken);
        return NoContent();
    }

    [HttpPost("{conversationId:guid}/leave")]
    public async Task<IActionResult> Leave(Guid conversationId, CancellationToken cancellationToken)
    {
        await leaveGroup.HandleAsync(conversationId, cancellationToken);
        return NoContent();
    }
}
