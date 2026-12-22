// The default texts of the automatic emails. Used by send-emails (when an application
// has no own text for a template, e.g. imported rounds) and by the team portal
// (portal/src/lib/fields.ts) as the starting text of a new application.

export type TemplateKey = "confirmation" | "invite" | "interview_booked" | "rejection" | "acceptance" | "feedback";
export interface EmailTemplate { subject: string; body: string }

export function defaultTemplates(pipeline: string): Record<TemplateKey, EmailTemplate> {
  return {
    confirmation: pipeline === "instant"
      ? {
          subject: "You're in: {application}",
          body:
            "Hi {first_name},\n\nthanks for registering for {application}. Your spot is confirmed.\n" +
            "We'll send you all details closer to the date.\n\nSee you there!\nYour OneAIM {location} team",
        }
      : {
          subject: "We received your application – {application}",
          body:
            "Hi {first_name},\n\nthank you for applying to {application}! We received your application " +
            "and will get back to you after the deadline ({deadline}).\n\nBest,\nYour OneAIM {location} team",
        },
    invite: {
      subject: "Interview invitation – {application}",
      body:
        "Hi {first_name},\n\nwe enjoyed reading your application and would love to get to know you " +
        "in a short interview (about 15 minutes).\n\nInterviews take place {interview_dates}. " +
        "Please pick a time slot by {book_by}:\n{booking_link}\n\n" +
        "If none of the times work for you, just reply to this email.\n\nBest,\nYour OneAIM {location} team",
    },
    interview_booked: {
      subject: "Interview confirmed – {application}",
      body:
        "Hi {first_name},\n\nyour interview is confirmed:\n\nWhen: {interview_time}\nWhere: {interview_place}\n" +
        "Meeting link: {meeting_link}\n\nNeed a different time? You can change your slot here:\n{booking_link}\n\n" +
        "See you soon!\nYour OneAIM {location} team",
    },
    rejection: {
      subject: "Your application to {application}",
      body:
        "Hi {first_name},\n\nthank you for your interest in {application}. We received many strong " +
        "applications and unfortunately can't offer you a spot this time.\n\nWe'd be happy to see you " +
        "apply again and at our open events.\n\nBest,\nYour OneAIM {location} team",
    },
    acceptance: {
      subject: "Welcome to {application}!",
      body:
        "Hi {first_name},\n\ncongratulations, you're in! We're excited to welcome you to {application}, " +
        "starting {start_date}.\n\nWe'll be in touch with all details shortly.\n\nBest,\nYour OneAIM {location} team",
    },
    feedback: {
      subject: "How was {application}? Your feedback",
      body:
        "Hi {first_name},\n\nthank you for taking part in {application}! We'd love to hear what you think, so we can make " +
        "the next round even better. It only takes a few minutes:\n{feedback_link}\n\nThank you!\nYour OneAIM {location} team",
    },
  };
}
