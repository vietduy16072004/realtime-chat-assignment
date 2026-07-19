using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using RealtimeChat.Domain.Identity;
using RealtimeChat.Domain.Media;

namespace RealtimeChat.Infrastructure.Persistence.Configurations;

public sealed class MediaAssetConfiguration : IEntityTypeConfiguration<MediaAsset>
{
    public void Configure(EntityTypeBuilder<MediaAsset> builder)
    {
        builder.ToTable("media_assets");
        builder.HasKey(x => x.Id);
        builder.Property(x => x.Id).HasColumnName("id");
        builder.Property(x => x.OwnerUserId).HasColumnName("owner_user_id").IsRequired();
        builder.Property(x => x.ObjectKey).HasColumnName("object_key").HasMaxLength(512).IsRequired();
        builder.Property(x => x.OriginalFileName).HasColumnName("original_file_name").HasMaxLength(MediaAsset.MaxFileNameLength).IsRequired();
        builder.Property(x => x.ContentType).HasColumnName("content_type").HasMaxLength(32).IsRequired();
        builder.Property(x => x.SizeBytes).HasColumnName("size_bytes").IsRequired();
        builder.Property(x => x.Width).HasColumnName("width").IsRequired();
        builder.Property(x => x.Height).HasColumnName("height").IsRequired();
        builder.Property(x => x.Sha256).HasColumnName("sha256").HasMaxLength(MediaAsset.Sha256HexLength).IsRequired();
        builder.Property(x => x.CreatedAt).HasColumnName("created_at").IsRequired();
        builder.Property(x => x.AttachedAt).HasColumnName("attached_at");
        builder.Property(x => x.DeletedAt).HasColumnName("deleted_at");
        builder.Property(x => x.Origin).HasColumnName("origin").HasConversion<string>().HasMaxLength(32).IsRequired();
        builder.Property(x => x.Provider).HasColumnName("provider").HasMaxLength(100);
        builder.Property(x => x.Model).HasColumnName("model").HasMaxLength(100);
        builder.HasIndex(x => x.ObjectKey).HasDatabaseName("ux_media_assets_object_key").IsUnique();
        builder.HasIndex(x => new { x.OwnerUserId, x.CreatedAt }).HasDatabaseName("ix_media_assets_owner_created");
        builder.HasOne<User>().WithMany().HasForeignKey(x => x.OwnerUserId).OnDelete(DeleteBehavior.Restrict);
    }
}
