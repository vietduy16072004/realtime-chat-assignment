using Microsoft.EntityFrameworkCore;
using RealtimeChat.Contracts.Messages;
using RealtimeChat.Domain.Chat;
using RealtimeChat.Infrastructure.Persistence;

namespace RealtimeChat.IntegrationTests.Messages;

public sealed class MessagePersistenceTests
{
    [Fact]
    public void ExistingMessageIndexesSupportIdempotencyAndCursorTimeline()
    {
        using var context = CreateContext();
        var entity = context.Model.FindEntityType(typeof(Message));
        Assert.NotNull(entity);

        var idempotency = Assert.Single(entity.GetIndexes(), index =>
            index.Properties.Select(x => x.Name).SequenceEqual(
                [nameof(Message.SenderId), nameof(Message.ClientMessageId)]));
        Assert.True(idempotency.IsUnique);
        Assert.Equal("IX_messages_sender_id_client_message_id", idempotency.GetDatabaseName());

        var timeline = Assert.Single(entity.GetIndexes(), index =>
            index.Properties.Select(x => x.Name).SequenceEqual(
                [nameof(Message.ConversationId), nameof(Message.CreatedAt), nameof(Message.Id)]));
        Assert.Equal("IX_messages_conversation_id_created_at_id", timeline.GetDatabaseName());
    }

    [Fact]
    public void ReceiptUsesMessageAndUserCompositePrimaryKey()
    {
        using var context = CreateContext();
        var entity = context.Model.FindEntityType(typeof(MessageReceipt));
        var primaryKey = entity?.FindPrimaryKey();

        Assert.NotNull(primaryKey);
        Assert.Equal(
            [nameof(MessageReceipt.MessageId), nameof(MessageReceipt.UserId)],
            primaryKey.Properties.Select(x => x.Name));
        Assert.Equal("PK_message_receipts", primaryKey.GetName());
    }

    [Fact]
    public void MessageContractsDoNotExposePrivatePersistenceOrIdentityFields()
    {
        var contractTypes = typeof(MessageResponse).Assembly.GetExportedTypes()
            .Where(x => x.Namespace?.StartsWith("RealtimeChat.Contracts.Messages", StringComparison.Ordinal) == true)
            .ToArray();
        var forbidden = new HashSet<string>(StringComparer.OrdinalIgnoreCase)
        {
            "DirectKey", "NormalizedEmail", "NormalizedUsername", "PasswordHash", "TokenHash",
            "ConstraintName",
        };

        Assert.NotEmpty(contractTypes);
        Assert.All(contractTypes, type => Assert.DoesNotContain(
            type.GetProperties(), property => forbidden.Contains(property.Name)));
    }

    private static RealtimeChatDbContext CreateContext()
    {
        var options = new DbContextOptionsBuilder<RealtimeChatDbContext>()
            .UseNpgsql("Host=127.0.0.1;Port=1;Database=model_only;Username=model_only;Password=model_only")
            .Options;
        return new RealtimeChatDbContext(options);
    }
}
