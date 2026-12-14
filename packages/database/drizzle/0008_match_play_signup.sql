CREATE TABLE IF NOT EXISTS `matchPlaySignupSeason` (
	`year` int NOT NULL,
	`opensOn` date NOT NULL,
	`closesOn` date NOT NULL,
	`updatedBy` varchar(36) NOT NULL,
	`updatedAt` datetime(3) NOT NULL,
	CONSTRAINT `matchPlaySignupSeason_year` PRIMARY KEY(`year`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `matchPlaySignupOption` (
	`id` int AUTO_INCREMENT NOT NULL,
	`year` int NOT NULL,
	`division` varchar(40) NOT NULL,
	`flight` varchar(10) NOT NULL,
	`isSenior` boolean NOT NULL,
	`sortOrder` int NOT NULL,
	CONSTRAINT `matchPlaySignupOption_id` PRIMARY KEY(`id`),
	CONSTRAINT `matchPlaySignupOption_year_division_flight` UNIQUE(`year`,`division`,`flight`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `matchPlaySignup` (
	`id` int AUTO_INCREMENT NOT NULL,
	`year` int NOT NULL,
	`clubId` int NOT NULL,
	`submitterName` varchar(100) NOT NULL,
	`submitterEmail` varchar(254) NOT NULL,
	`submitterPhone` varchar(20) NOT NULL,
	`notes` varchar(2000),
	`submittedAt` datetime(3) NOT NULL,
	`ipHash` varchar(64) NOT NULL,
	CONSTRAINT `matchPlaySignup_id` PRIMARY KEY(`id`),
	INDEX `matchPlaySignup_year_club` (`year`,`clubId`),
	CONSTRAINT `matchPlaySignup_clubId_club_id_fk` FOREIGN KEY (`clubId`) REFERENCES `club`(`id`) ON DELETE no action ON UPDATE no action
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `matchPlaySignupEntry` (
	`id` int AUTO_INCREMENT NOT NULL,
	`signupId` int NOT NULL,
	`division` varchar(40) NOT NULL,
	`flight` varchar(10) NOT NULL,
	`isSenior` boolean NOT NULL,
	`captainName` varchar(100) NOT NULL,
	`captainEmail` varchar(254) NOT NULL,
	`captainPhone` varchar(20) NOT NULL,
	`status` varchar(10) NOT NULL DEFAULT 'pending',
	`possibleDuplicateOfId` int,
	`captainContactId` int,
	`teamId` int,
	`reviewedBy` varchar(36),
	`reviewedAt` datetime(3),
	CONSTRAINT `matchPlaySignupEntry_id` PRIMARY KEY(`id`),
	INDEX `matchPlaySignupEntry_signup` (`signupId`),
	INDEX `matchPlaySignupEntry_team` (`teamId`),
	CONSTRAINT `matchPlaySignupEntry_signupId_matchPlaySignup_id_fk` FOREIGN KEY (`signupId`) REFERENCES `matchPlaySignup`(`id`) ON DELETE no action ON UPDATE no action
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
