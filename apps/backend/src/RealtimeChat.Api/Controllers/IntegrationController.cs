using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using RealtimeChat.Api.Authentication;
using RealtimeChat.Application.Features.Integration.GetConversation;
using RealtimeChat.Application.Features.Integration.JoinGroup;
using RealtimeChat.Application.Features.Integration.ListConversations;
using RealtimeChat.Application.Features.Integration.ListMessages;
using RealtimeChat.Application.Features.Integration.SendMessage;
using RealtimeChat.Contracts.Integration;

namespace RealtimeChat.Api.Controllers;

[ApiController]
[Authorize(AuthenticationSchemes = IntegrationAuthenticationDefaults.Scheme)]
[Route("api/integration")]
[ProducesResponseType(StatusCodes.Status401Unauthorized)]
public sealed class IntegrationController(
    ListIntegrationConversationsHandler listConversations,
    GetIntegrationConversationHandler getConversation,
    ListIntegrationConversationMessagesHandler listConversationMessages,
    ListIntegrationSystemMessagesHandler listSystemMessages,
    IntegrationJoinGroupHandler joinGroup,
    IntegrationSendMessageHandler sendMessage) : ControllerBase
{
    [HttpGet("conversations")]
    public async Task<ActionResult<IntegrationConversationPageResponse>> ListConversations(
        [FromHeader(Name = IntegrationAuthenticationDefaults.HeaderName)] string? integrationKey,
        [FromQuery] string? cursor,
        [FromQuery] int limit = 100,
        [FromQuery] DateTimeOffset? updatedSince = null,
        [FromQuery] string? conversationType = null,
        CancellationToken cancellationToken = default)
    {
        _ = integrationKey;
        return Ok(await listConversations.HandleAsync(
            cursor, limit, updatedSince, conversationType, cancellationToken));
    }

    [HttpGet("conversations/{conversationId:guid}")]
    public async Task<ActionResult<IntegrationConversationDetailResponse>> GetConversation(
        Guid conversationId,
        [FromHeader(Name = IntegrationAuthenticationDefaults.HeaderName)] string? integrationKey,
        CancellationToken cancellationToken)
    {
        _ = integrationKey;
        return Ok(await getConversation.HandleAsync(conversationId, cancellationToken));
    }

    [HttpGet("conversations/{conversationId:guid}/messages")]
    public async Task<ActionResult<IntegrationMessagePageResponse>> ListConversationMessages(
        Guid conversationId,
        [FromHeader(Name = IntegrationAuthenticationDefaults.HeaderName)] string? integrationKey,
        [FromQuery] string? cursor,
        [FromQuery] int limit = 100,
        [FromQuery] DateTimeOffset? from = null,
        [FromQuery] DateTimeOffset? to = null,
        CancellationToken cancellationToken = default)
    {
        _ = integrationKey;
        return Ok(await listConversationMessages.HandleAsync(
            conversationId, cursor, limit, from, to, cancellationToken));
    }

    [HttpGet("messages")]
    public async Task<ActionResult<IntegrationMessagePageResponse>> ListMessages(
        [FromHeader(Name = IntegrationAuthenticationDefaults.HeaderName)] string? integrationKey,
        [FromQuery] DateTimeOffset? from,
        [FromQuery] DateTimeOffset? to,
        [FromQuery] string? cursor,
        [FromQuery] int limit = 200,
        CancellationToken cancellationToken = default)
    {
        _ = integrationKey;
        return Ok(await listSystemMessages.HandleAsync(
            from, to, cursor, limit, cancellationToken));
    }

    [HttpPost("conversations/{conversationId:guid}/join")]
    public async Task<ActionResult<IntegrationJoinGroupResponse>> JoinGroup(
        Guid conversationId,
        IntegrationJoinGroupRequest request,
        [FromHeader(Name = IntegrationAuthenticationDefaults.HeaderName)] string? integrationKey,
        CancellationToken cancellationToken)
    {
        _ = integrationKey;
        return Ok(await joinGroup.HandleAsync(
            conversationId, request.ActorUserId, cancellationToken));
    }

    [HttpPost("conversations/{conversationId:guid}/messages")]
    public async Task<ActionResult<IntegrationSendMessageResponse>> SendMessage(
        Guid conversationId,
        IntegrationSendMessageRequest request,
        [FromHeader(Name = IntegrationAuthenticationDefaults.HeaderName)] string? integrationKey,
        CancellationToken cancellationToken)
    {
        _ = integrationKey;
        var result = await sendMessage.HandleAsync(
            conversationId,
            request.ActorUserId,
            request.ClientMessageId,
            request.Text,
            request.ReplyToMessageId,
            cancellationToken);
        return result.WasCreated
            ? CreatedAtAction(nameof(ListConversationMessages), new { conversationId }, result)
            : Ok(result);
    }
}
