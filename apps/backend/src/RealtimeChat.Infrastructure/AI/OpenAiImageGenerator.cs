using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using System.Text.Json.Serialization;
using RealtimeChat.Application.Abstractions.Ai;
using RealtimeChat.Application.Common.Exceptions;
using RealtimeChat.Infrastructure.Media;

namespace RealtimeChat.Infrastructure.Ai;

public sealed class OpenAiImageGenerator(HttpClient httpClient, AiImageOptions options)
    : IAiImageGenerator, IAiImageProviderDiagnostics
{
    public async Task<AiImageProviderDiagnosticResult> CheckAsync(
        CancellationToken cancellationToken)
    {
        var configuredModel = options.OpenAI.Model.Trim();
        if (!options.Enabled)
            return Diagnostic(false, false, AiImageConnectionStatus.Disabled);
        if (!IsConfigured(out var baseUri))
            return Diagnostic(true, false, AiImageConnectionStatus.NotConfigured);

        var connectionStatus = await GetDiagnosticStatusAsync(
            new Uri(baseUri, "models"), cancellationToken);
        if (connectionStatus != HttpStatusCode.OK)
        {
            return Diagnostic(true, true, connectionStatus switch
            {
                HttpStatusCode.Unauthorized or HttpStatusCode.Forbidden =>
                    AiImageConnectionStatus.InvalidCredential,
                HttpStatusCode.TooManyRequests => AiImageConnectionStatus.RateLimited,
                _ => AiImageConnectionStatus.ProviderUnavailable,
            });
        }

        var modelStatus = await GetDiagnosticStatusAsync(
            new Uri(baseUri, $"models/{Uri.EscapeDataString(configuredModel)}"), cancellationToken);
        return modelStatus switch
        {
            HttpStatusCode.OK => Diagnostic(
                true, true, AiImageConnectionStatus.Connected, AiImageModelStatus.Available),
            HttpStatusCode.Forbidden or HttpStatusCode.NotFound => Diagnostic(
                true, true, AiImageConnectionStatus.Connected, AiImageModelStatus.Unavailable),
            HttpStatusCode.TooManyRequests => Diagnostic(
                true, true, AiImageConnectionStatus.Connected, AiImageModelStatus.Unknown,
                AiImageDiagnosticDetail.ModelLookupRateLimited),
            _ => Diagnostic(
                true, true, AiImageConnectionStatus.Connected, AiImageModelStatus.Unknown,
                AiImageDiagnosticDetail.ModelLookupUnavailable),
        };
    }

    public async Task<GeneratedAiImage> GenerateAsync(
        AiImageGenerationRequest request,
        CancellationToken cancellationToken)
    {
        var baseUri = ValidateGenerationConfiguration(request);
        using var message = CreateAuthorizedRequest(
            HttpMethod.Post, new Uri(baseUri, "images/generations"));
        message.Content = JsonContent.Create(new OpenAiGenerationRequest(
            options.OpenAI.Model,
            request.Prompt,
            1,
            options.OpenAI.Size,
            options.OpenAI.Quality,
            options.OpenAI.OutputFormat));

        HttpResponseMessage response;
        try
        {
            response = await httpClient.SendAsync(
                message, HttpCompletionOption.ResponseHeadersRead, cancellationToken);
        }
        catch (OperationCanceledException) when (!cancellationToken.IsCancellationRequested)
        {
            throw ProviderUnavailable();
        }
        catch (HttpRequestException)
        {
            throw ProviderUnavailable();
        }

        using (response)
        {
            if (!response.IsSuccessStatusCode)
                throw await SafeGenerationFailureAsync(response, cancellationToken);
            OpenAiGenerationResponse? payload;
            try
            {
                payload = await response.Content.ReadFromJsonAsync<OpenAiGenerationResponse>(
                    cancellationToken: cancellationToken);
            }
            catch (Exception exception) when (exception is not OperationCanceledException)
            {
                throw InvalidResponse();
            }

            var encoded = payload?.Data?.FirstOrDefault()?.Base64Json;
            if (string.IsNullOrWhiteSpace(encoded)) throw InvalidResponse();
            byte[] bytes;
            try { bytes = Convert.FromBase64String(encoded); }
            catch (FormatException) { throw InvalidResponse(); }
            if (bytes.Length == 0) throw InvalidResponse();
            if (bytes.LongLength > ImageSharpImageProcessor.MaxUploadBytes)
                throw new AiImageGenerationException(
                    AiImageErrorCode.InvalidResponse,
                    "The generated image exceeds the media size limit.");

            return new GeneratedAiImage(
                bytes, "image/png", null, null, "OpenAI", options.OpenAI.Model);
        }
    }

    private async Task<HttpStatusCode?> GetDiagnosticStatusAsync(
        Uri endpoint,
        CancellationToken cancellationToken)
    {
        using var request = CreateAuthorizedRequest(HttpMethod.Get, endpoint);
        try
        {
            using var response = await httpClient.SendAsync(
                request, HttpCompletionOption.ResponseHeadersRead, cancellationToken);
            return response.StatusCode;
        }
        catch (OperationCanceledException) when (!cancellationToken.IsCancellationRequested)
        {
            return null;
        }
        catch (HttpRequestException)
        {
            return null;
        }
    }

    private HttpRequestMessage CreateAuthorizedRequest(HttpMethod method, Uri endpoint)
    {
        var request = new HttpRequestMessage(method, endpoint);
        request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", options.OpenAI.ApiKey);
        return request;
    }

    private bool IsConfigured(out Uri baseUri)
    {
        var validUri = Uri.TryCreate(
            options.OpenAI.BaseUrl.TrimEnd('/') + "/", UriKind.Absolute, out var parsed)
            && parsed.Scheme is "http" or "https";
        baseUri = parsed ?? new Uri("https://api.openai.com/v1/");
        return options.Provider.Equals("OpenAI", StringComparison.OrdinalIgnoreCase)
            && !string.IsNullOrWhiteSpace(options.OpenAI.ApiKey)
            && !string.IsNullOrWhiteSpace(options.OpenAI.Model)
            && validUri;
    }

    private Uri ValidateGenerationConfiguration(AiImageGenerationRequest request)
    {
        if (!options.Enabled || !IsConfigured(out var baseUri))
            throw new AiImageGenerationException(
                AiImageErrorCode.Disabled,
                "AI image generation is not configured on the server.");
        if (request.Size != options.OpenAI.Size || options.OpenAI.Size != "1024x1024")
            throw new AiImageGenerationException(
                AiImageErrorCode.Disabled,
                "AI image generation size is not supported.");
        if (options.OpenAI.OutputFormat != "png"
            || options.OpenAI.Quality is not ("low" or "medium" or "high"))
            throw new AiImageGenerationException(
                AiImageErrorCode.Disabled,
                "AI image generation output settings are not supported.");
        return baseUri;
    }

    private AiImageProviderDiagnosticResult Diagnostic(
        bool enabled,
        bool configured,
        AiImageConnectionStatus connectionStatus,
        AiImageModelStatus modelStatus = AiImageModelStatus.Unknown,
        AiImageDiagnosticDetail detail = AiImageDiagnosticDetail.None) => new(
            enabled,
            configured,
            "OpenAI",
            options.OpenAI.Model.Trim(),
            connectionStatus,
            modelStatus,
            AiImageGenerationStatus.NotVerified,
            detail);

    private static async Task<AiImageGenerationException> SafeGenerationFailureAsync(
        HttpResponseMessage response,
        CancellationToken cancellationToken)
    {
        var classification = response.StatusCode is HttpStatusCode.Forbidden or HttpStatusCode.TooManyRequests
            ? await ReadProviderClassificationAsync(response, cancellationToken)
            : string.Empty;
        return response.StatusCode switch
        {
            HttpStatusCode.Unauthorized => new(
                AiImageErrorCode.InvalidCredential,
                "OpenAI authentication failed. Check the server configuration."),
            HttpStatusCode.Forbidden when IsVerificationRequired(classification) => new(
                AiImageErrorCode.VerificationRequired,
                "OpenAI connection succeeded, but this project is not currently authorized to generate images."),
            HttpStatusCode.Forbidden => new(
                AiImageErrorCode.ModelUnavailable,
                "OpenAI connection succeeded, but the configured image model is not available to this project."),
            HttpStatusCode.TooManyRequests when IsInsufficientQuota(classification) => new(
                AiImageErrorCode.QuotaUnavailable,
                "OpenAI connection succeeded, but this project has no available quota for image generation."),
            HttpStatusCode.TooManyRequests => new(
                AiImageErrorCode.RateLimited,
                "OpenAI image generation is temporarily rate limited. Please retry explicitly later."),
            _ when (int)response.StatusCode >= 500 => ProviderUnavailable(),
            _ => new(
                AiImageErrorCode.ModelUnavailable,
                "The configured AI image model could not generate this request."),
        };
    }

    private static async Task<string> ReadProviderClassificationAsync(
        HttpResponseMessage response,
        CancellationToken cancellationToken)
    {
        try
        {
            await using var stream = await response.Content.ReadAsStreamAsync(cancellationToken);
            using var document = await JsonDocument.ParseAsync(stream, cancellationToken: cancellationToken);
            if (!document.RootElement.TryGetProperty("error", out var error)) return string.Empty;
            var code = error.TryGetProperty("code", out var codeValue) ? codeValue.GetString() : null;
            var type = error.TryGetProperty("type", out var typeValue) ? typeValue.GetString() : null;
            return $"{code} {type}".Trim().ToLowerInvariant();
        }
        catch (Exception exception) when (exception is not OperationCanceledException)
        {
            return string.Empty;
        }
    }

    private static bool IsInsufficientQuota(string value) =>
        value.Contains("insufficient_quota", StringComparison.Ordinal);

    private static bool IsVerificationRequired(string value) =>
        value.Contains("verification", StringComparison.Ordinal)
        || value.Contains("organization_verification", StringComparison.Ordinal);

    private static AiImageGenerationException ProviderUnavailable() => new(
        AiImageErrorCode.ProviderUnavailable,
        "OpenAI is temporarily unavailable.");

    private static AiImageGenerationException InvalidResponse() => new(
        AiImageErrorCode.InvalidResponse,
        "OpenAI returned an invalid image response.");

    private sealed record OpenAiGenerationRequest(
        string Model,
        string Prompt,
        [property: JsonPropertyName("n")] int Count,
        string Size,
        string Quality,
        [property: JsonPropertyName("output_format")] string OutputFormat);

    private sealed record OpenAiGenerationResponse(IReadOnlyList<OpenAiImageData>? Data);

    private sealed record OpenAiImageData(
        [property: JsonPropertyName("b64_json")] string? Base64Json);
}
