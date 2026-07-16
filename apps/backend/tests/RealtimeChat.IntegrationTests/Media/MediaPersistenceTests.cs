using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata;
using RealtimeChat.Contracts.Messages;
using RealtimeChat.Domain.Chat;
using RealtimeChat.Domain.Media;
using RealtimeChat.Infrastructure.Persistence;

namespace RealtimeChat.IntegrationTests.Media;

public sealed class MediaPersistenceTests
{
    [Fact]
    public void MediaAssetMappingHasOnlyMetadataAndRequiredIndexes()
    {
        using var context = CreateContext();
        var entity = context.Model.FindEntityType(typeof(MediaAsset));
        Assert.NotNull(entity);
        Assert.Equal("media_assets", entity.GetTableName());
        Assert.DoesNotContain(entity.GetProperties(), x => x.ClrType == typeof(byte[]));
        Assert.Equal("ux_media_assets_object_key", Assert.Single(
            entity.GetIndexes(), x => x.Properties.Count == 1
                && x.Properties[0].Name == nameof(MediaAsset.ObjectKey))
            .GetDatabaseName());
        Assert.Equal("ix_media_assets_owner_created", Assert.Single(
            entity.GetIndexes(), x => x.Properties.Select(p => p.Name).SequenceEqual(
                [nameof(MediaAsset.OwnerUserId), nameof(MediaAsset.CreatedAt)]))
            .GetDatabaseName());
        var ownerForeignKey = Assert.Single(entity.GetForeignKeys());
        Assert.Equal(DeleteBehavior.Restrict, ownerForeignKey.DeleteBehavior);
    }

    [Fact]
    public void MessageMediaMappingIsNullableUniqueFilteredAndRestricted()
    {
        using var context = CreateContext();
        var entity = context.Model.FindEntityType(typeof(Message));
        Assert.NotNull(entity);
        var property = entity.FindProperty(nameof(Message.MediaAssetId));
        Assert.NotNull(property);
        Assert.True(property.IsNullable);
        Assert.Equal("media_asset_id", property.GetColumnName());
        var index = Assert.Single(entity.GetIndexes(), x =>
            x.Properties.Select(p => p.Name).SequenceEqual([nameof(Message.MediaAssetId)]));
        Assert.True(index.IsUnique);
        Assert.Equal("media_asset_id IS NOT NULL", index.GetFilter());
        Assert.Equal("ux_messages_media_asset_id", index.GetDatabaseName());
        var foreignKey = Assert.Single(entity.GetForeignKeys(), x => x.Properties.Contains(property));
        Assert.Equal(DeleteBehavior.Restrict, foreignKey.DeleteBehavior);
    }

    [Fact]
    public void PublicMessageContractsDoNotExposeStorageInternals()
    {
        var properties = typeof(MessageResponse).Assembly.GetExportedTypes()
            .SelectMany(x => x.GetProperties())
            .Select(x => x.Name)
            .ToArray();
        Assert.DoesNotContain("ObjectKey", properties);
        Assert.DoesNotContain("Sha256", properties);
        Assert.DoesNotContain("BucketName", properties);
        Assert.DoesNotContain("AccessKey", properties);
        Assert.DoesNotContain("SecretKey", properties);
    }

    private static RealtimeChatDbContext CreateContext()
    {
        var options = new DbContextOptionsBuilder<RealtimeChatDbContext>()
            .UseNpgsql("Host=127.0.0.1;Port=1;Database=model_only;Username=model_only;Password=model_only")
            .Options;
        return new RealtimeChatDbContext(options);
    }
}
