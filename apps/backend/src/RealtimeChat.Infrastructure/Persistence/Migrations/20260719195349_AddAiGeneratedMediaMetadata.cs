using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace RealtimeChat.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class AddAiGeneratedMediaMetadata : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "model",
                table: "media_assets",
                type: "character varying(100)",
                maxLength: 100,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "origin",
                table: "media_assets",
                type: "character varying(32)",
                maxLength: 32,
                nullable: false,
                defaultValue: "UserUpload");

            migrationBuilder.AddColumn<string>(
                name: "provider",
                table: "media_assets",
                type: "character varying(100)",
                maxLength: 100,
                nullable: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "model",
                table: "media_assets");

            migrationBuilder.DropColumn(
                name: "origin",
                table: "media_assets");

            migrationBuilder.DropColumn(
                name: "provider",
                table: "media_assets");
        }
    }
}
