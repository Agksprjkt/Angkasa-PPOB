import RouteStatus from '@/components/RouteStatus';

export default function Forbidden() {
  return <RouteStatus code={403} />;
}
