using Microsoft.EntityFrameworkCore;
using RealtimeChat.Domain.Chat;
using RealtimeChat.Domain.Identity;
using RealtimeChat.Domain.Media;

namespace RealtimeChat.Infrastructure.Persistence;

public sealed class RealtimeChatDbContext(DbContextOptions<RealtimeChatDbContext> options)
    : DbContext(options)
{
    public DbSet<User> Users => Set<User>();
    public DbSet<RefreshToken> RefreshTokens => Set<RefreshToken>();
    public DbSet<Conversation> Conversations => Set<Conversation>();
    public DbSet<ConversationMember> ConversationMembers => Set<ConversationMember>();
    public DbSet<Message> Messages => Set<Message>();
    public DbSet<MessageReceipt> MessageReceipts => Set<MessageReceipt>();
    public DbSet<MediaAsset> MediaAssets => Set<MediaAsset>();

    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        modelBuilder.ApplyConfigurationsFromAssembly(typeof(RealtimeChatDbContext).Assembly);
        base.OnModelCreating(modelBuilder);
    }
}
