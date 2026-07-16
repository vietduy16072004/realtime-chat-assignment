using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using RealtimeChat.Domain.Chat;
using RealtimeChat.Domain.Identity;

namespace RealtimeChat.Infrastructure.Persistence.Configurations;

public sealed class ConversationConfiguration : IEntityTypeConfiguration<Conversation>
{
    public void Configure(EntityTypeBuilder<Conversation> builder)
    {
        builder.ToTable("conversations");
        builder.HasKey(x => x.Id);
        builder.Property(x => x.Id).HasColumnName("id");
        builder.Property(x => x.Type).HasColumnName("type").HasConversion<string>().HasMaxLength(32).IsRequired();
        builder.Property(x => x.Title).HasColumnName("title").HasMaxLength(Conversation.MaxTitleLength);
        builder.Property(x => x.DirectKey).HasColumnName("direct_key").HasMaxLength(65);
        builder.Property(x => x.CreatedByUserId).HasColumnName("created_by_user_id").IsRequired();
        builder.Property(x => x.CreatedAt).HasColumnName("created_at").IsRequired();
        builder.Property(x => x.UpdatedAt).HasColumnName("updated_at").IsRequired();
        builder.Property(x => x.LastMessageAt).HasColumnName("last_message_at");
        builder.HasIndex(x => x.LastMessageAt);
        builder.HasIndex(x => x.DirectKey)
            .HasDatabaseName("ux_conversations_direct_key")
            .IsUnique()
            .HasFilter("direct_key IS NOT NULL");
        builder.HasOne<User>().WithMany().HasForeignKey(x => x.CreatedByUserId).OnDelete(DeleteBehavior.Restrict);
    }
}
