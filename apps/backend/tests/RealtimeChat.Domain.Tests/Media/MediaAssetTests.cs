using RealtimeChat.Domain.Chat;
using RealtimeChat.Domain.Common;
using RealtimeChat.Domain.Media;

namespace RealtimeChat.Domain.Tests.Media;

public sealed class MediaAssetTests
{
    [Fact]
    public void ValidAssetNormalizesMetadataAndUtcTimestamps()
    {
        var created = new DateTimeOffset(2026, 7, 16, 12, 0, 0, TimeSpan.FromHours(7));
        var asset = Create(createdAt: created, fileName: "../photo.png");

        Assert.Equal("photo.png", asset.OriginalFileName);
        Assert.Equal(TimeSpan.Zero, asset.CreatedAt.Offset);
        Assert.Equal(new string('a', 64), asset.Sha256);
    }

    [Theory]
    [InlineData("image/gif", 10, 1, 1)]
    [InlineData("image/png", 0, 1, 1)]
    [InlineData("image/png", 10, 0, 1)]
    [InlineData("image/png", 10, 1, 0)]
    public void InvalidMetadataIsRejected(string contentType, long size, int width, int height)
    {
        Assert.Throws<DomainException>(() => Create(
            contentType: contentType, sizeBytes: size, width: width, height: height));
    }

    [Fact]
    public void AttachIsSingleUseAndDeleteIsIdempotent()
    {
        var asset = Create();
        var attachedAt = DateTimeOffset.UtcNow.AddMinutes(1);
        asset.Attach(attachedAt);
        Assert.Equal(TimeSpan.Zero, asset.AttachedAt?.Offset);
        Assert.Throws<DomainException>(() => asset.Attach(attachedAt.AddSeconds(1)));

        asset.SoftDelete(attachedAt.AddMinutes(1));
        Assert.Equal(TimeSpan.Zero, asset.DeletedAt?.Offset);
        var deletedAt = asset.DeletedAt;
        asset.SoftDelete(attachedAt.AddMinutes(2));
        Assert.Equal(deletedAt, asset.DeletedAt);
    }

    [Fact]
    public void MessageMediaRulesAndCaptionNormalizationAreEnforced()
    {
        var common = new object[] { Guid.NewGuid(), Guid.NewGuid(), Guid.NewGuid(), Guid.NewGuid() };
        Assert.Throws<DomainException>(() => new Message(
            (Guid)common[0], (Guid)common[1], (Guid)common[2], (Guid)common[3],
            MessageType.Text, "text", null, DateTimeOffset.UtcNow, Guid.NewGuid()));
        Assert.Throws<DomainException>(() => new Message(
            Guid.NewGuid(), Guid.NewGuid(), Guid.NewGuid(), Guid.NewGuid(),
            MessageType.Image, null, null, DateTimeOffset.UtcNow));

        var image = new Message(
            Guid.NewGuid(), Guid.NewGuid(), Guid.NewGuid(), Guid.NewGuid(),
            MessageType.Image, "  caption  ", null, DateTimeOffset.UtcNow, Guid.NewGuid());
        Assert.Equal("caption", image.Text);
        Assert.Throws<DomainException>(() => new Message(
            Guid.NewGuid(), Guid.NewGuid(), Guid.NewGuid(), Guid.NewGuid(),
            MessageType.Image, new string('x', Message.MaxTextLength + 1), null,
            DateTimeOffset.UtcNow, Guid.NewGuid()));
    }

    private static MediaAsset Create(
        DateTimeOffset? createdAt = null,
        string fileName = "photo.png",
        string contentType = "image/png",
        long sizeBytes = 10,
        int width = 1,
        int height = 1) => new(
            Guid.NewGuid(), Guid.NewGuid(), $"images/2026/07/{Guid.NewGuid():N}.png",
            fileName, contentType, sizeBytes, width, height, new string('a', 64),
            createdAt ?? DateTimeOffset.UtcNow);
}
