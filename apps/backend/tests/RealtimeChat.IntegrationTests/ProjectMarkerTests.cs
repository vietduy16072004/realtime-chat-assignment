namespace RealtimeChat.IntegrationTests;

public sealed class ProjectMarkerTests
{
    [Fact]
    public void ApiAssemblyIsAvailable()
    {
        Assert.Equal("RealtimeChat.Api", typeof(Api.ProjectMarker).Assembly.GetName().Name);
    }
}
