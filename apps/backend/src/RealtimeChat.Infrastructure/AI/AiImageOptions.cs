using Microsoft.Extensions.Configuration;

namespace RealtimeChat.Infrastructure.Ai;

public sealed record AiImageOptions(
    bool Enabled,
    string Provider,
    OpenAiImageOptions OpenAI)
{
    public static AiImageOptions FromConfiguration(IConfiguration configuration)
    {
        var section = configuration.GetSection("AiImage");
        var openAi = section.GetSection("OpenAI");
        return new AiImageOptions(
            section.GetValue<bool>("Enabled"),
            section["Provider"]?.Trim() ?? "OpenAI",
            new OpenAiImageOptions(
                openAi["ApiKey"] ?? string.Empty,
                openAi["BaseUrl"]?.Trim() ?? "https://api.openai.com/v1",
                openAi["Model"]?.Trim() ?? "gpt-image-2",
                openAi["Size"]?.Trim() ?? "1024x1024",
                openAi["Quality"]?.Trim() ?? "low",
                openAi["OutputFormat"]?.Trim() ?? "png",
                Math.Clamp(openAi.GetValue<int?>("TimeoutSeconds") ?? 180, 1, 600)));
    }
}

public sealed record OpenAiImageOptions(
    string ApiKey,
    string BaseUrl,
    string Model,
    string Size,
    string Quality,
    string OutputFormat,
    int TimeoutSeconds);
