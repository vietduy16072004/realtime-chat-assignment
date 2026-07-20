using Microsoft.Extensions.Configuration;
using RealtimeChat.Infrastructure.Configuration;

namespace RealtimeChat.IntegrationTests.Configuration;

public sealed class ChatAssistantOptionsTests
{
    [Fact]
    public void ValidUserIdMarksOnlyConfiguredAssistant()
    {
        var assistantId = Guid.NewGuid();
        var options = FromValue(assistantId.ToString());

        Assert.True(options.IsAssistant(assistantId));
        Assert.False(options.IsAssistant(Guid.NewGuid()));
    }

    [Theory]
    [InlineData(null)]
    [InlineData("")]
    [InlineData("not-a-guid")]
    [InlineData("00000000-0000-0000-0000-000000000000")]
    public void MissingOrInvalidUserIdSafelyMarksNobody(string? value)
    {
        var options = FromValue(value);

        Assert.Null(options.UserId);
        Assert.False(options.IsAssistant(Guid.NewGuid()));
    }

    private static ChatAssistantOptions FromValue(string? value)
    {
        var configuration = new ConfigurationBuilder()
            .AddInMemoryCollection(new Dictionary<string, string?>
            {
                ["ChatAssistant:UserId"] = value,
            })
            .Build();
        return ChatAssistantOptions.FromConfiguration(configuration);
    }
}
