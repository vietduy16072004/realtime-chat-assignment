using RealtimeChat.Application.Abstractions.Ai;
using RealtimeChat.Application.Common.Exceptions;
using RealtimeChat.Application.Features.AiImages.GenerateAiImage;
using RealtimeChat.Application.Tests.Authentication;
using RealtimeChat.Application.Tests.Media;
using RealtimeChat.Application.Tests.Messages;
using RealtimeChat.Domain.Media;

namespace RealtimeChat.Application.Tests.AiImages;

public sealed class GenerateAiImageHandlerTests
{
    [Fact]
    public async Task RejectsUnauthorizedBlankAndOverlongPrompts()
    {
        await Assert.ThrowsAsync<RealtimeChat.Application.Common.Exceptions.AuthenticationException>(() =>
            CreateHandler(new FakeCurrentUser(false, null)).HandleAsync("robot", CancellationToken.None));
        var handler = CreateHandler(new FakeCurrentUser(true, Guid.NewGuid()));
        await Assert.ThrowsAsync<ValidationException>(() => handler.HandleAsync("   ", CancellationToken.None));
        await Assert.ThrowsAsync<ValidationException>(() => handler.HandleAsync(
            new string('x', GenerateAiImageHandler.MaximumPromptLength + 1), CancellationToken.None));
    }

    [Fact]
    public async Task StoresOwnedUnattachedAiMediaAndReturnsMetadata()
    {
        var ownerId = Guid.NewGuid();
        var assets = new FakeMediaAssetRepository();
        var storage = new FakeMediaObjectStorage();
        var generator = new FakeAiImageGenerator();
        var result = await CreateHandler(
            new FakeCurrentUser(true, ownerId), generator, assets, storage)
            .HandleAsync("  friendly robot  ", CancellationToken.None);

        var asset = Assert.Single(assets.Assets);
        Assert.Equal(ownerId, asset.OwnerUserId);
        Assert.Equal(MediaOrigin.AiGenerated, asset.Origin);
        Assert.Equal("Fake", asset.Provider);
        Assert.Equal("fake-image-1", asset.Model);
        Assert.Null(asset.AttachedAt);
        Assert.False(result.IsAttached);
        Assert.True(result.IsAiGenerated);
        Assert.Equal("AiGenerated", result.MediaOrigin);
        Assert.Equal("friendly robot", generator.LastPrompt);
        Assert.Single(storage.Objects);
    }

    private static GenerateAiImageHandler CreateHandler(
        FakeCurrentUser user,
        FakeAiImageGenerator? generator = null,
        FakeMediaAssetRepository? assets = null,
        FakeMediaObjectStorage? storage = null) => new(
            user,
            generator ?? new FakeAiImageGenerator(),
            new FakeImageProcessor(),
            storage ?? new FakeMediaObjectStorage(),
            assets ?? new FakeMediaAssetRepository(),
            new FakeUnitOfWork());

    private sealed class FakeAiImageGenerator : IAiImageGenerator
    {
        public string? LastPrompt { get; private set; }

        public Task<GeneratedAiImage> GenerateAsync(
            AiImageGenerationRequest request,
            CancellationToken cancellationToken)
        {
            LastPrompt = request.Prompt;
            return Task.FromResult(new GeneratedAiImage(
                [1, 2, 3], "image/png", 1, 1, "Fake", "fake-image-1"));
        }
    }
}
