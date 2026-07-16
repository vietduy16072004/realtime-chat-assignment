using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using RealtimeChat.Application.Features.Messages.DeleteMessage;
using RealtimeChat.Application.Features.Messages.EditMessage;
using RealtimeChat.Application.Features.Messages.ListMessages;
using RealtimeChat.Application.Features.Messages.MarkMessageDelivered;
using RealtimeChat.Application.Features.Messages.MarkMessageRead;
using RealtimeChat.Application.Features.Messages.SendTextMessage;
using RealtimeChat.Application.Features.Messages.SendImageMessage;
using RealtimeChat.Contracts.Messages;

namespace RealtimeChat.Api.Controllers;

[ApiController]
[Authorize]
[Route("api/conversations/{conversationId:guid}/messages")]
public sealed class MessagesController(
    SendTextMessageHandler send,
    ListMessagesHandler list,
    EditMessageHandler edit,
    DeleteMessageHandler delete,
    MarkMessageDeliveredHandler markDelivered,
    MarkMessageReadHandler markRead,
    SendImageMessageHandler sendImage) : ControllerBase
{
    [HttpPost]
    public async Task<ActionResult<MessageResponse>> Send(
        Guid conversationId,
        SendTextMessageRequest request,
        CancellationToken cancellationToken)
    {
        var result = await send.HandleAsync(
            new SendTextMessageCommand(
                conversationId,
                request.ClientMessageId,
                request.Text,
                request.ReplyToMessageId),
            cancellationToken);
        return result.WasCreated
            ? CreatedAtAction(nameof(List), new { conversationId }, result.Message)
            : Ok(result.Message);
    }

    [HttpPost("image")]
    public async Task<ActionResult<MessageResponse>> SendImage(
        Guid conversationId,
        SendImageMessageRequest request,
        CancellationToken cancellationToken)
    {
        var result = await sendImage.HandleAsync(new SendImageMessageCommand(
            conversationId,
            request.ClientMessageId,
            request.MediaAssetId,
            request.Caption,
            request.ReplyToMessageId), cancellationToken);
        return result.WasCreated
            ? CreatedAtAction(nameof(List), new { conversationId }, result.Message)
            : Ok(result.Message);
    }

    [HttpGet]
    public async Task<ActionResult<MessagePageResponse>> List(
        Guid conversationId,
        [FromQuery] string? cursor,
        [FromQuery] int limit = 50,
        CancellationToken cancellationToken = default) =>
        Ok(await list.HandleAsync(
            new ListMessagesQuery(conversationId, cursor, limit), cancellationToken));

    [HttpPatch("{messageId:guid}")]
    public async Task<ActionResult<MessageResponse>> Edit(
        Guid conversationId,
        Guid messageId,
        EditMessageRequest request,
        CancellationToken cancellationToken) =>
        Ok(await edit.HandleAsync(conversationId, messageId, request.Text, cancellationToken));

    [HttpDelete("{messageId:guid}")]
    public async Task<IActionResult> Delete(
        Guid conversationId,
        Guid messageId,
        CancellationToken cancellationToken)
    {
        await delete.HandleAsync(conversationId, messageId, cancellationToken);
        return NoContent();
    }

    [HttpPost("{messageId:guid}/delivered")]
    public async Task<IActionResult> MarkDelivered(
        Guid conversationId,
        Guid messageId,
        CancellationToken cancellationToken)
    {
        await markDelivered.HandleAsync(conversationId, messageId, cancellationToken);
        return NoContent();
    }

    [HttpPost("{messageId:guid}/read")]
    public async Task<IActionResult> MarkRead(
        Guid conversationId,
        Guid messageId,
        CancellationToken cancellationToken)
    {
        await markRead.HandleAsync(conversationId, messageId, cancellationToken);
        return NoContent();
    }
}
