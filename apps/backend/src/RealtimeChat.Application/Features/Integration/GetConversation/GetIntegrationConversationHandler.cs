using RealtimeChat.Application.Abstractions.Persistence;
using RealtimeChat.Application.Common.Exceptions;
using RealtimeChat.Contracts.Integration;

namespace RealtimeChat.Application.Features.Integration.GetConversation;

public sealed class GetIntegrationConversationHandler(IIntegrationRepository repository)
{
    public async Task<IntegrationConversationDetailResponse> HandleAsync(
        Guid conversationId, CancellationToken cancellationToken)
    {
        var model = await repository.GetConversationAsync(conversationId, cancellationToken)
            ?? throw new NotFoundException("Conversation was not found.");
        return IntegrationResponseMapper.ToDetail(model);
    }
}
