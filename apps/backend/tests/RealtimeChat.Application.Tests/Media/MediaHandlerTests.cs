using RealtimeChat.Application.Common.Exceptions;
using RealtimeChat.Application.Features.Media.DeleteMediaAsset;
using RealtimeChat.Application.Features.Media.GetImageContent;
using RealtimeChat.Application.Features.Media.UploadImage;
using RealtimeChat.Application.Features.Messages.DeleteMessage;
using RealtimeChat.Application.Features.Messages.SendImageMessage;
using RealtimeChat.Application.Tests.Authentication;
using RealtimeChat.Application.Tests.Conversations;
using RealtimeChat.Application.Tests.Messages;
using RealtimeChat.Application.Tests.Realtime;
using RealtimeChat.Contracts.Realtime;
using RealtimeChat.Domain.Chat;
using RealtimeChat.Domain.Media;

namespace RealtimeChat.Application.Tests.Media;

public sealed class MediaHandlerTests
{
    [Fact]
    public async Task UploadRejectsUnauthorizedEmptyAndProcessorValidation()
    {
        var assets = new FakeMediaAssetRepository();
        var storage = new FakeMediaObjectStorage();
        await Assert.ThrowsAsync<RealtimeChat.Application.Common.Exceptions.AuthenticationException>(() =>
            new UploadImageHandler(
                new FakeCurrentUser(false, null), new FakeImageProcessor(), storage, assets, new FakeUnitOfWork())
                .HandleAsync(new MemoryStream(), "image.png", 1, CancellationToken.None));

        var handler = new UploadImageHandler(
            new FakeCurrentUser(true, Guid.NewGuid()), new FakeImageProcessor(), storage, assets,
            new FakeUnitOfWork());
        await Assert.ThrowsAsync<ValidationException>(() => handler.HandleAsync(
            new MemoryStream(), "image.png", 0, CancellationToken.None));

        var invalidProcessor = new FakeImageProcessor
        {
            ExceptionToThrow = new ValidationException("invalid image"),
        };
        await Assert.ThrowsAsync<ValidationException>(() => new UploadImageHandler(
            new FakeCurrentUser(true, Guid.NewGuid()), invalidProcessor, storage, assets,
            new FakeUnitOfWork()).HandleAsync(
                new MemoryStream([1]), "image.png", 1, CancellationToken.None));
    }

    [Fact]
    public async Task UploadStoresNormalizedObjectAndCompensatesDatabaseFailure()
    {
        var ownerId = Guid.NewGuid();
        var assets = new FakeMediaAssetRepository();
        var storage = new FakeMediaObjectStorage();
        var result = await new UploadImageHandler(
            new FakeCurrentUser(true, ownerId), new FakeImageProcessor(), storage, assets,
            new FakeUnitOfWork()).HandleAsync(
                new MemoryStream([9]), "../photo.png", 1, CancellationToken.None);

        Assert.Equal("photo.png", result.OriginalFileName);
        Assert.StartsWith("/api/media/images/", result.ContentUrl);
        Assert.Single(storage.Objects);
        Assert.DoesNotContain("photo", storage.Objects.Keys.Single(), StringComparison.OrdinalIgnoreCase);
        Assert.DoesNotContain("ObjectKey", result.GetType().GetProperties().Select(x => x.Name));
        Assert.Equal("UserUpload", result.MediaOrigin);
        Assert.False(result.IsAiGenerated);

        var failingStorage = new FakeMediaObjectStorage();
        await Assert.ThrowsAsync<InvalidOperationException>(() => new UploadImageHandler(
            new FakeCurrentUser(true, ownerId), new FakeImageProcessor(), failingStorage,
            new FakeMediaAssetRepository(),
            new FakeUnitOfWork { ExceptionToThrow = new InvalidOperationException("database failure") })
            .HandleAsync(new MemoryStream([9]), "photo.png", 1, CancellationToken.None));
        Assert.Equal(1, failingStorage.DeleteCount);
        Assert.Empty(failingStorage.Objects);

        await Assert.ThrowsAsync<InvalidOperationException>(() => new UploadImageHandler(
            new FakeCurrentUser(true, ownerId), new FakeImageProcessor(),
            new FakeMediaObjectStorage { ThrowOnUpload = true }, new FakeMediaAssetRepository(),
            new FakeUnitOfWork()).HandleAsync(
                new MemoryStream([9]), "photo.png", 1, CancellationToken.None));
    }

    [Fact]
    public async Task ImageSendAttachesUpdatesConversationPublishesAfterSaveAndIsIdempotent()
    {
        var senderId = Guid.NewGuid();
        var recipientId = Guid.NewGuid();
        var conversations = SeedConversation(senderId, recipientId);
        var conversation = conversations.Conversations.Values.Single();
        var before = conversation.LastMessageAt;
        var asset = CreateAsset(senderId, MediaOrigin.AiGenerated);
        var assets = new FakeMediaAssetRepository();
        assets.Assets.Add(asset);
        var messages = new FakeMessageRepository(conversations)
        {
            MediaResolver = id => id == asset.Id
                ? new(id, asset.OriginalFileName, asset.ContentType, asset.SizeBytes, asset.Width, asset.Height, asset.Origin)
                : null,
        };
        var unitOfWork = new FakeUnitOfWork();
        var publisher = new FakeRealtimePublisher { PersistenceCompleted = () => unitOfWork.SaveCount == 1 };
        var handler = new SendImageMessageHandler(
            new FakeCurrentUser(true, senderId), conversations, messages, assets, unitOfWork,
            publisher, new FakeRealtimeAudience(senderId, recipientId));
        var command = new SendImageMessageCommand(
            conversation.Id, Guid.NewGuid(), asset.Id, "  caption  ", null);

        var created = await handler.HandleAsync(command, CancellationToken.None);
        var duplicate = await handler.HandleAsync(command, CancellationToken.None);

        Assert.True(created.WasCreated);
        Assert.False(duplicate.WasCreated);
        Assert.Equal("Image", created.Message.Type);
        Assert.Equal("caption", created.Message.Text);
        Assert.Equal(asset.Id, created.Message.Media?.Id);
        Assert.True(created.Message.Media?.IsAiGenerated);
        Assert.NotNull(asset.AttachedAt);
        Assert.NotEqual(before, conversation.LastMessageAt);
        Assert.NotNull(conversation.LastMessageAt);
        Assert.True(publisher.PublishedAfterPersistence);
        var realtimeEvent = Assert.Single(publisher.Events);
        Assert.Equal(RealtimeEventNames.MessageCreated, realtimeEvent.EventName);
        var realtimePayload = Assert.IsType<MessageCreatedRealtimeEvent>(realtimeEvent.Payload);
        Assert.True(realtimePayload.Message.Media!.IsAiGenerated);
    }

    [Fact]
    public async Task ImageSendRejectsInvalidAudienceAssetAndConflictingRetry()
    {
        var ownerId = Guid.NewGuid();
        var memberId = Guid.NewGuid();
        var outsiderId = Guid.NewGuid();
        var conversations = SeedConversation(ownerId, memberId);
        var conversationId = conversations.Conversations.Keys.Single();
        var assets = new FakeMediaAssetRepository();
        var asset = CreateAsset(ownerId);
        assets.Assets.Add(asset);
        var messages = new FakeMessageRepository(conversations);

        await Assert.ThrowsAsync<ForbiddenException>(() => new SendImageMessageHandler(
            new FakeCurrentUser(true, outsiderId), conversations, messages, assets, new FakeUnitOfWork())
            .HandleAsync(new(conversationId, Guid.NewGuid(), asset.Id, null, null), CancellationToken.None));
        await Assert.ThrowsAsync<NotFoundException>(() => new SendImageMessageHandler(
            new FakeCurrentUser(true, ownerId), conversations, messages, assets, new FakeUnitOfWork())
            .HandleAsync(new(conversationId, Guid.NewGuid(), Guid.NewGuid(), null, null), CancellationToken.None));

        var otherAsset = CreateAsset(memberId);
        assets.Assets.Add(otherAsset);
        await Assert.ThrowsAsync<ForbiddenException>(() => new SendImageMessageHandler(
            new FakeCurrentUser(true, ownerId), conversations, messages, assets, new FakeUnitOfWork())
            .HandleAsync(new(conversationId, Guid.NewGuid(), otherAsset.Id, null, null), CancellationToken.None));

        var clientId = Guid.NewGuid();
        var handler = new SendImageMessageHandler(
            new FakeCurrentUser(true, ownerId), conversations, messages, assets, new FakeUnitOfWork());
        await handler.HandleAsync(new(conversationId, clientId, asset.Id, null, null), CancellationToken.None);
        await Assert.ThrowsAsync<ConflictException>(() => handler.HandleAsync(
            new(conversationId, clientId, asset.Id, "different", null), CancellationToken.None));
        await Assert.ThrowsAsync<ConflictException>(() => handler.HandleAsync(
            new(conversationId, Guid.NewGuid(), asset.Id, null, null), CancellationToken.None));

        var deletedAsset = CreateAsset(ownerId);
        deletedAsset.SoftDelete(DateTimeOffset.UtcNow.AddSeconds(1));
        assets.Assets.Add(deletedAsset);
        await Assert.ThrowsAsync<ConflictException>(() => handler.HandleAsync(
            new(conversationId, Guid.NewGuid(), deletedAsset.Id, null, null), CancellationToken.None));
    }

    [Fact]
    public async Task RealtimePublisherFailureDoesNotRollbackImageMessage()
    {
        var ownerId = Guid.NewGuid();
        var conversations = SeedConversation(ownerId, Guid.NewGuid());
        var asset = CreateAsset(ownerId);
        var assets = new FakeMediaAssetRepository();
        assets.Assets.Add(asset);
        var messages = new FakeMessageRepository(conversations);
        var unitOfWork = new FakeUnitOfWork();

        var result = await new SendImageMessageHandler(
            new FakeCurrentUser(true, ownerId), conversations, messages, assets, unitOfWork,
            new FakeRealtimePublisher { ThrowOnPublish = true }, new FakeRealtimeAudience(ownerId))
            .HandleAsync(new(
                conversations.Conversations.Keys.Single(), Guid.NewGuid(), asset.Id, null, null),
                CancellationToken.None);

        Assert.True(result.WasCreated);
        Assert.Equal(1, unitOfWork.SaveCount);
        Assert.NotNull(asset.AttachedAt);
        Assert.Single(messages.Messages);
    }

    [Fact]
    public async Task ContentAuthorizationAndDirectAssetDeleteFollowOwnershipAndMembership()
    {
        var ownerId = Guid.NewGuid();
        var memberId = Guid.NewGuid();
        var outsiderId = Guid.NewGuid();
        var conversations = SeedConversation(ownerId, memberId);
        var asset = CreateAsset(ownerId);
        var assets = new FakeMediaAssetRepository();
        assets.Assets.Add(asset);
        var storage = new FakeMediaObjectStorage();
        storage.Objects[asset.ObjectKey] = [1, 2, 3];

        var preview = await new GetImageContentHandler(
            new FakeCurrentUser(true, ownerId), assets, conversations, storage)
            .HandleAsync(asset.Id, CancellationToken.None);
        await preview.Object.DisposeAsync();
        await Assert.ThrowsAsync<NotFoundException>(() => new GetImageContentHandler(
            new FakeCurrentUser(true, outsiderId), assets, conversations, storage)
            .HandleAsync(asset.Id, CancellationToken.None));

        asset.Attach(DateTimeOffset.UtcNow.AddSeconds(1));
        assets.Attachments[asset.Id] = (conversations.Conversations.Keys.Single(), false);
        var memberContent = await new GetImageContentHandler(
            new FakeCurrentUser(true, memberId), assets, conversations, storage)
            .HandleAsync(asset.Id, CancellationToken.None);
        await memberContent.Object.DisposeAsync();
        conversations.Memberships.Single(x => x.UserId == memberId).Leave(DateTimeOffset.UtcNow.AddMinutes(1));
        await Assert.ThrowsAsync<NotFoundException>(() => new GetImageContentHandler(
            new FakeCurrentUser(true, memberId), assets, conversations, storage)
            .HandleAsync(asset.Id, CancellationToken.None));

        await Assert.ThrowsAsync<ConflictException>(() => new DeleteMediaAssetHandler(
            new FakeCurrentUser(true, ownerId), assets, storage, new FakeUnitOfWork())
            .HandleAsync(asset.Id, CancellationToken.None));
    }

    [Fact]
    public async Task UnattachedAndImageMessageDeleteAreIdempotentAndStorageFailureIsBestEffort()
    {
        var ownerId = Guid.NewGuid();
        var memberId = Guid.NewGuid();
        var conversations = SeedConversation(ownerId, memberId);
        var storage = new FakeMediaObjectStorage { ThrowOnDelete = true };
        var assets = new FakeMediaAssetRepository();
        var unattached = CreateAsset(ownerId);
        assets.Assets.Add(unattached);
        var deleteAsset = new DeleteMediaAssetHandler(
            new FakeCurrentUser(true, ownerId), assets, storage, new FakeUnitOfWork());
        await deleteAsset.HandleAsync(unattached.Id, CancellationToken.None);
        await deleteAsset.HandleAsync(unattached.Id, CancellationToken.None);
        Assert.NotNull(unattached.DeletedAt);
        Assert.Equal(1, storage.DeleteCount);

        var attached = CreateAsset(ownerId);
        attached.Attach(DateTimeOffset.UtcNow.AddSeconds(1));
        assets.Assets.Add(attached);
        var message = new Message(
            Guid.NewGuid(), conversations.Conversations.Keys.Single(), ownerId, Guid.NewGuid(),
            MessageType.Image, "private caption", null, DateTimeOffset.UtcNow, attached.Id);
        var messages = new FakeMessageRepository(conversations);
        messages.Messages.Add(message);
        messages.MediaResolver = _ => new(
            attached.Id, attached.OriginalFileName, attached.ContentType,
            attached.SizeBytes, attached.Width, attached.Height);
        var publisher = new FakeRealtimePublisher();
        var deleteMessage = new DeleteMessageHandler(
            new FakeCurrentUser(true, ownerId), conversations, messages, new FakeUnitOfWork(),
            publisher, new FakeRealtimeAudience(ownerId, memberId), assets, storage);

        await deleteMessage.HandleAsync(message.ConversationId, message.Id, CancellationToken.None);
        await deleteMessage.HandleAsync(message.ConversationId, message.Id, CancellationToken.None);
        var payload = Assert.IsType<MessageDeletedRealtimeEvent>(Assert.Single(publisher.Events).Payload);
        Assert.Null(payload.Message.Text);
        Assert.Null(payload.Message.Media);
        Assert.NotNull(attached.DeletedAt);
        await Assert.ThrowsAsync<NotFoundException>(() => new GetImageContentHandler(
            new FakeCurrentUser(true, ownerId), assets, conversations, storage)
            .HandleAsync(attached.Id, CancellationToken.None));
    }

    private static FakeConversationRepository SeedConversation(Guid firstId, Guid secondId)
    {
        var repository = new FakeConversationRepository();
        var conversation = Conversation.CreateDirect(
            Guid.NewGuid(), firstId, secondId, firstId, DateTimeOffset.UtcNow.AddHours(-1));
        repository.Seed(conversation,
            new(conversation.Id, firstId, ConversationMemberRole.Member, conversation.CreatedAt),
            new(conversation.Id, secondId, ConversationMemberRole.Member, conversation.CreatedAt));
        return repository;
    }

    private static MediaAsset CreateAsset(
        Guid ownerId,
        MediaOrigin origin = MediaOrigin.UserUpload) => new(
        Guid.NewGuid(), ownerId, $"images/2026/07/{Guid.NewGuid():N}.png", "photo.png",
        "image/png", 3, 1, 1, new string('a', 64), DateTimeOffset.UtcNow,
        origin, origin == MediaOrigin.AiGenerated ? "Fake" : null,
        origin == MediaOrigin.AiGenerated ? "fake-image-1" : null);
}
