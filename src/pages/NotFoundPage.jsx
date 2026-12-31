import { Link } from 'react-router-dom';
import { FileQuestion } from 'lucide-react';
import { Card, CardContent, Button } from '../components/ui';
import { ROUTES } from '../config/constants';

export default function NotFoundPage() {
  return (
    <div className="min-h-dvh bg-slate-50 flex items-center justify-center p-4">
      <Card className="w-full max-w-sm">
        <CardContent className="text-center py-8 px-6">
          <div className="h-12 w-12 rounded-xl bg-slate-100 border border-slate-200 text-slate-500 flex items-center justify-center mx-auto mb-3.5">
            <FileQuestion className="h-6 w-6" />
          </div>
          <h1 className="text-lg font-semibold text-slate-900">Page not found</h1>
          <Link to={ROUTES.HOME} className="inline-block mt-5">
            <Button variant="primary">View Menu</Button>
          </Link>
        </CardContent>
      </Card>
    </div>
  );
}
