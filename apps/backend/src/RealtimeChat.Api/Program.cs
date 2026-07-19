using System.Text;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.IdentityModel.Tokens;
using RealtimeChat.Api.Authentication;
using RealtimeChat.Api.ErrorHandling;
using RealtimeChat.Api.Realtime;
using RealtimeChat.Application.Abstractions.Authentication;
using RealtimeChat.Application.Abstractions.Realtime;
using RealtimeChat.Application.Features.Authentication.GetCurrentUser;
using RealtimeChat.Application.Features.Authentication.Login;
using RealtimeChat.Application.Features.Authentication.Logout;
using RealtimeChat.Application.Features.Authentication.Refresh;
using RealtimeChat.Application.Features.Authentication.Register;
using RealtimeChat.Application.Features.Users.SearchUsers;
using RealtimeChat.Application.Features.Conversations.AddGroupMember;
using RealtimeChat.Application.Features.Conversations.CreateDirectConversation;
using RealtimeChat.Application.Features.Conversations.CreateGroupConversation;
using RealtimeChat.Application.Features.Conversations.GetConversation;
using RealtimeChat.Application.Features.Conversations.LeaveGroup;
using RealtimeChat.Application.Features.Conversations.ListConversations;
using RealtimeChat.Application.Features.Conversations.RemoveGroupMember;
using RealtimeChat.Application.Features.Conversations.TransferGroupOwnership;
using RealtimeChat.Application.Features.Conversations.UpdateGroupTitle;
using RealtimeChat.Application.Features.Conversations.GroupSystemMessages;
using RealtimeChat.Application.Features.Messages.DeleteMessage;
using RealtimeChat.Application.Features.Messages.EditMessage;
using RealtimeChat.Application.Features.Messages.ListMessages;
using RealtimeChat.Application.Features.Messages.MarkMessageDelivered;
using RealtimeChat.Application.Features.Messages.MarkMessageRead;
using RealtimeChat.Application.Features.Messages.SendTextMessage;
using RealtimeChat.Application.Features.Messages.SendImageMessage;
using RealtimeChat.Application.Features.Media.UploadImage;
using RealtimeChat.Application.Features.Media.GetImageContent;
using RealtimeChat.Application.Features.Media.DeleteMediaAsset;
using RealtimeChat.Application.Features.AiImages.GenerateAiImage;
using RealtimeChat.Application.Features.AiImages.GetAiImageStatus;
using RealtimeChat.Infrastructure;
using RealtimeChat.Infrastructure.Authentication;
using RealtimeChat.Api.Configuration;
using RealtimeChat.Application.Features.Integration.ListConversations;
using RealtimeChat.Application.Features.Integration.GetConversation;
using RealtimeChat.Application.Features.Integration.ListMessages;
using RealtimeChat.Application.Features.Integration.JoinGroup;
using RealtimeChat.Application.Features.Integration.SendMessage;

var builder = WebApplication.CreateBuilder(args);

// Add services to the container.

builder.Services.AddControllers();
builder.Services.AddSignalR();
builder.Services.AddFrontendCors(builder.Configuration);
// Learn more about configuring OpenAPI at https://aka.ms/aspnet/openapi
builder.Services.AddOpenApi();
builder.Services.AddProblemDetails();
builder.Services.AddExceptionHandler<GlobalExceptionHandler>();
builder.Services.AddHttpContextAccessor();
builder.Services.AddScoped<ICurrentUser, HttpContextCurrentUser>();
builder.Services.AddScoped<RegisterHandler>();
builder.Services.AddScoped<LoginHandler>();
builder.Services.AddScoped<RefreshHandler>();
builder.Services.AddScoped<LogoutHandler>();
builder.Services.AddScoped<GetCurrentUserHandler>();
builder.Services.AddScoped<SearchUsersHandler>();
builder.Services.AddScoped<CreateDirectConversationHandler>();
builder.Services.AddScoped<CreateGroupConversationHandler>();
builder.Services.AddScoped<ListConversationsHandler>();
builder.Services.AddScoped<GetConversationHandler>();
builder.Services.AddScoped<UpdateGroupTitleHandler>();
builder.Services.AddScoped<AddGroupMemberHandler>();
builder.Services.AddScoped<RemoveGroupMemberHandler>();
builder.Services.AddScoped<TransferGroupOwnershipHandler>();
builder.Services.AddScoped<LeaveGroupHandler>();
builder.Services.AddScoped<GroupSystemMessageWriter>();
builder.Services.AddScoped<SendTextMessageHandler>();
builder.Services.AddScoped<SendImageMessageHandler>();
builder.Services.AddScoped<ListMessagesHandler>();
builder.Services.AddScoped<EditMessageHandler>();
builder.Services.AddScoped<DeleteMessageHandler>();
builder.Services.AddScoped<MarkMessageDeliveredHandler>();
builder.Services.AddScoped<MarkMessageReadHandler>();
builder.Services.AddScoped<UploadImageHandler>();
builder.Services.AddScoped<GetImageContentHandler>();
builder.Services.AddScoped<DeleteMediaAssetHandler>();
builder.Services.AddScoped<GenerateAiImageHandler>();
builder.Services.AddScoped<GetAiImageStatusHandler>();
builder.Services.AddScoped<ListIntegrationConversationsHandler>();
builder.Services.AddScoped<GetIntegrationConversationHandler>();
builder.Services.AddScoped<ListIntegrationConversationMessagesHandler>();
builder.Services.AddScoped<ListIntegrationSystemMessagesHandler>();
builder.Services.AddScoped<IntegrationJoinGroupHandler>();
builder.Services.AddScoped<IntegrationSendMessageHandler>();
builder.Services.AddSingleton<IRealtimeConnectionTracker, RealtimeConnectionTracker>();
builder.Services.AddSingleton<IRealtimeEventPublisher, SignalRRealtimeEventPublisher>();
builder.Services.AddSingleton<IIntegrationApiKeyValidator, IntegrationApiKeyValidator>();

var jwtOptions = JwtOptions.FromConfiguration(builder.Configuration);
builder.Services
    .AddAuthentication(JwtBearerDefaults.AuthenticationScheme)
    .AddJwtBearer(options =>
    {
        options.MapInboundClaims = false;
        options.Events = new JwtBearerEvents
        {
            OnMessageReceived = context =>
            {
                var token = context.Request.Query["access_token"];
                if (!string.IsNullOrEmpty(token)
                    && context.HttpContext.Request.Path.StartsWithSegments("/hubs/chat"))
                    context.Token = token;
                return Task.CompletedTask;
            },
        };
        options.TokenValidationParameters = new TokenValidationParameters
        {
            ValidateIssuer = true,
            ValidIssuer = jwtOptions.Issuer,
            ValidateAudience = true,
            ValidAudience = jwtOptions.Audience,
            ValidateLifetime = true,
            ValidateIssuerSigningKey = true,
            IssuerSigningKey = new SymmetricSecurityKey(
                Encoding.UTF8.GetBytes(jwtOptions.SigningKey)),
            RequireExpirationTime = true,
            RequireSignedTokens = true,
            ClockSkew = TimeSpan.FromMinutes(1),
        };
    })
    .AddScheme<AuthenticationSchemeOptions, IntegrationApiKeyAuthenticationHandler>(
        IntegrationAuthenticationDefaults.Scheme, _ => { });
builder.Services.AddAuthorization();
builder.Services.AddInfrastructure(builder.Configuration);

var app = builder.Build();

// Configure the HTTP request pipeline.
if (app.Environment.IsDevelopment())
{
    app.MapOpenApi();
}

app.UseExceptionHandler();

app.UseHttpsRedirection();
app.UseCors(CorsPolicyNames.Frontend);
app.UseAuthentication();
app.UseAuthorization();

app.MapControllers();
app.MapHub<ChatHub>("/hubs/chat", options =>
{
    options.CloseOnAuthenticationExpiration = true;
});

app.Run();
