"use client";

import { Card, PageHeader, QueryView, SampleNotice, useDisplay } from "../_components/ui";
import { useNotices } from "../_lib/services";

export default function NoticesPage() {
  const show = useDisplay();
  const notices = useNotices();

  return (
    <>
      <PageHeader page="notices" />
      <SampleNotice />
      <QueryView query={notices} isEmpty={(all) => all.length === 0}>
        {(all) =>
          all.map((notice) => (
            <Card key={notice.id} title={show.text(notice.title)}>
              <p className="whitespace-pre-line">{show.text(notice.body)}</p>
              <p className="mt-(--space-2) text-(length:--font-size-caption) text-muted-foreground">{show.date(notice.date)}</p>
            </Card>
          ))
        }
      </QueryView>
    </>
  );
}
