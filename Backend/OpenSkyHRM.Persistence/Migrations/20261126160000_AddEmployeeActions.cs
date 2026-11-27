using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using OpenSkyHRM.Persistence;

#nullable disable

namespace OpenSkyHRM.Persistence.Migrations;

[DbContext(typeof(AppDbContext))]
[Migration("20261126160000_AddEmployeeActions")]
public partial class AddEmployeeActions : Migration
{
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.Sql(
            """
            CREATE TABLE IF NOT EXISTS "EmployeeActions" (
                "Id" uuid NOT NULL,
                "EmployeeId" uuid NOT NULL,
                "ActionType" character varying(40) NOT NULL,
                "EffectiveDate" timestamp without time zone NOT NULL,
                "Status" character varying(32) NOT NULL DEFAULT 'Applied',
                "AppliedAt" timestamp without time zone NULL,
                "Title" character varying(200) NOT NULL,
                "Details" character varying(2000) NULL,
                "WarningFromDate" timestamp without time zone NULL,
                "WarningToDate" timestamp without time zone NULL,
                "FromJobTitleId" uuid NULL,
                "FromJobTitleName" character varying(160) NULL,
                "ToJobTitleId" uuid NULL,
                "ToJobTitleName" character varying(160) NULL,
                "FromGradeId" uuid NULL,
                "FromGradeName" character varying(160) NULL,
                "ToGradeId" uuid NULL,
                "ToGradeName" character varying(160) NULL,
                "FromPositionId" uuid NULL,
                "FromPositionName" character varying(160) NULL,
                "ToPositionId" uuid NULL,
                "ToPositionName" character varying(160) NULL,
                "FromDepartmentId" uuid NULL,
                "FromDepartmentName" character varying(160) NULL,
                "ToDepartmentId" uuid NULL,
                "ToDepartmentName" character varying(160) NULL,
                "FromLocationId" uuid NULL,
                "FromLocationName" character varying(160) NULL,
                "ToLocationId" uuid NULL,
                "ToLocationName" character varying(160) NULL,
                "FromBusinessUnitId" uuid NULL,
                "FromBusinessUnitName" character varying(160) NULL,
                "ToBusinessUnitId" uuid NULL,
                "ToBusinessUnitName" character varying(160) NULL,
                "CreatedByUsername" character varying(120) NULL,
                "LifecycleEventId" uuid NULL,
                "CreatedAt" timestamp without time zone NOT NULL,
                "UpdatedAt" timestamp without time zone NULL,
                "IsDeleted" boolean NOT NULL DEFAULT FALSE,
                CONSTRAINT "PK_EmployeeActions" PRIMARY KEY ("Id"),
                CONSTRAINT "FK_EmployeeActions_Employees_EmployeeId" FOREIGN KEY ("EmployeeId")
                    REFERENCES "Employees" ("Id") ON DELETE CASCADE
            );

            CREATE INDEX IF NOT EXISTS "IX_EmployeeActions_EmployeeId"
                ON "EmployeeActions" ("EmployeeId");

            CREATE INDEX IF NOT EXISTS "IX_EmployeeActions_Status_EffectiveDate"
                ON "EmployeeActions" ("Status", "EffectiveDate");
            """);
    }

    protected override void Down(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.Sql(
            """
            DROP TABLE IF EXISTS "EmployeeActions";
            """);
    }
}
