"use client";

import Link from "next/link";
import { useQuery } from "@tanstack/react-query";

import { People } from "./people";

import moment from "@/lib/moment";
import { siteConfig } from "@/config/site";
import { useAuth } from "@/contexts/auth-context";
import { useCoworkingSpaceCalendar } from "@/hooks/use-coworking-space-calendar";
import { useFavoriteCoworkingSpace } from "@/hooks/use-favorite-coworking-space";
import { useStrapiAPI } from "@/hooks/use-strapi-api";
import { CoworkingSpace } from "@/models/coworking-space";
import { Service } from "@/models/service";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import { Skeleton } from "@/components/ui/skeleton";

export function TodayPlanning() {
  const { user } = useAuth();
  const { fetchAll } = useStrapiAPI();

  const today = moment();
  const now = today.valueOf();

  const { data: spaces = [] } = useQuery({
    queryKey: ["coworking-spaces"],
    queryFn: () => fetchAll(CoworkingSpace.strapiAPIParams),
  });
  const { selected, select, latestServiceId } =
    useFavoriteCoworkingSpace(spaces);

  const { data: space, isLoading } = useCoworkingSpaceCalendar({
    coworkingSpaceId: selected?.documentId,
    startDate: today,
    endDate: today,
  });
  const slotsOf = (s: Service) => {
    if (!s.findAvailabilityForDate(today) || !space) return [];

    return s
      .getTimeSlot(today)
      .map((t) => {
        const start = today
          .clone()
          .startOf("day")
          .hour(t.hour)
          .minute(t.minute);

        return { start, end: start.clone().add(s.bookingDuration, "minutes") };
      })
      .filter(
        (x) => !space.unavailabilities.some((u) => u.overlaps(x.start, x.end)),
      )
      .map((x) => ({ start: x.start.valueOf(), end: x.end.valueOf() }));
  };
  const seatsOf = (s: Service) =>
    s.findAvailabilityForDate(today)?.numberOfSeats ?? 0;
  const allServices = space?.services ?? [];
  // Services open today, most seats first.
  const openServices = allServices
    .filter((s) => slotsOf(s).length > 0)
    .sort((a, b) => seatsOf(b) - seatsOf(a));
  const known = (id?: string | null) =>
    openServices.find((s) => s.documentId === id);
  // ponytail: no picker, other services go through the booking page.
  const chosen = known(latestServiceId) ?? openServices[0] ?? null;
  const closed = !!space && openServices.length === 0;

  const name = selected?.name ?? "";
  const isOpenNow = (s: Service) =>
    slotsOf(s).some((x) => x.start <= now && now < x.end);
  const note = "rounded-md bg-muted px-3 py-2 text-sm";

  return (
    <Card className="mb-8">
      <CardHeader className="space-y-3 p-4 sm:p-6">
        <div className="flex items-start justify-between gap-2">
          <div>
            <CardTitle className="text-lg">
              Aujourd&apos;hui{name && ` à ${name}`}
            </CardTitle>
            <CardDescription className="mt-1 first-letter:uppercase">
              {today.format("dddd D MMMM")}
            </CardDescription>
          </div>
          {selected && (
            <Button asChild size="sm" variant="outline" className="shrink-0">
              <Link
                href={`${siteConfig.path.calendar.href}?coworkingSpaceId=${selected.documentId}`}
              >
                Voir la semaine
              </Link>
            </Button>
          )}
        </div>
        {spaces.length > 1 && (
          <div className="flex flex-wrap gap-2">
            {spaces.map((s) => (
              <Button
                key={s.documentId}
                size="sm"
                variant={
                  s.documentId === selected?.documentId ? "default" : "outline"
                }
                onClick={() => select(s.documentId)}
              >
                {s.name}
              </Button>
            ))}
          </div>
        )}
      </CardHeader>
      <CardContent className="p-4 pt-0 sm:p-6 sm:pt-0">
        {isLoading || !space ? (
          <div className="space-y-3">
            <Skeleton className="h-4 w-24" />
            <Skeleton className="h-8 w-full" />
            <Skeleton className="h-8 w-full" />
            <Skeleton className="h-9 w-48" />
          </div>
        ) : (
          <div className="space-y-4">
            <People
              services={allServices}
              chosenId={chosen?.documentId}
              me={user?.firstNameWithInitial}
              isOpenNow={isOpenNow}
            />
            <Separator />
            {closed && <p className={note}>Fermé aujourd&apos;hui</p>}
            <Button asChild className="w-full sm:w-auto">
              <Link href={siteConfig.path.book.href}>Réserver maintenant</Link>
            </Button>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
