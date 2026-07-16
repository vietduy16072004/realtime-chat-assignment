using Microsoft.EntityFrameworkCore;
using RealtimeChat.Contracts.Conversations;
using RealtimeChat.Domain.Chat;
using RealtimeChat.Infrastructure.Persistence;

namespace RealtimeChat.IntegrationTests.Conversations;

public sealed class ConversationPersistenceTests
{
    [Fact]
    public void EfModelMapsDirectKeyAndFilteredUniqueIndex()
    {
        var options = new DbContextOptionsBuilder<RealtimeChatDbContext>()
            .UseNpgsql("Host=127.0.0.1;Port=1;Database=model_only;Username=model_only;Password=model_only")
            .Options;
        using var context = new RealtimeChatDbContext(options);
        var entity = context.Model.FindEntityType(typeof(Conversation));
        Assert.NotNull(entity);

        var property = entity.FindProperty(nameof(Conversation.DirectKey));
        Assert.NotNull(property);
        Assert.Equal("direct_key", property.GetColumnName());
        Assert.Equal(65, property.GetMaxLength());

        var index = Assert.Single(entity.GetIndexes(), x => x.Properties.Contains(property));
        Assert.True(index.IsUnique);
        Assert.Equal("ux_conversations_direct_key", index.GetDatabaseName());
        Assert.Equal("direct_key IS NOT NULL", index.GetFilter());
    }

    [Fact]
    public void ConversationContractsDoNotExposeDirectKeyOrPrivateIdentityFields()
    {
        var contractTypes = typeof(ConversationDetailResponse).Assembly
            .GetExportedTypes()
            .Where(x => x.Namespace?.StartsWith("RealtimeChat.Contracts.Conversations", StringComparison.Ordinal) == true)
            .ToArray();
        var forbiddenNames = new HashSet<string>(StringComparer.OrdinalIgnoreCase)
        {
            "DirectKey", "NormalizedEmail", "NormalizedUsername", "PasswordHash", "TokenHash",
        };

        Assert.NotEmpty(contractTypes);
        Assert.All(contractTypes, type => Assert.DoesNotContain(
            type.GetProperties(), property => forbiddenNames.Contains(property.Name)));
    }
}
